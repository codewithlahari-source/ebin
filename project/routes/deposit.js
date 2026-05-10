/**
 * routes/deposit.js
 *
 * Verification flow:
 *   POST /api/deposit         -> creates a PENDING deposit + code, no points yet
 *   POST /api/sensor-data     -> bin sensor confirms count: marks VERIFIED + credits points
 *   GET  /api/points/:userId  -> total points
 */
const express = require('express');
const router = express.Router();

const { admin, db } = require('../firebaseAdmin');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');
const { calculatePoints, generateDepositCode } = require('../utils/points');

async function generateUniqueCode(maxTries = 6) {
  for (let i = 0; i < maxTries; i++) {
    const code = generateDepositCode();
    const exists = await db
      .collection('deposits')
      .where('generatedCode', '==', code)
      .where('status', '==', 'pending')
      .limit(1)
      .get();
    if (exists.empty) return code;
  }
  return `BAT${Date.now().toString().slice(-5)}`;
}

/**
 * POST /api/deposit
 * Body: { batteryCount }
 * Creates a pending deposit. No points credited until /sensor-data verifies.
 */
router.post('/deposit', verifyFirebaseToken, async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const batteryCount = Number(req.body.batteryCount);
    const binId = (req.body.binId || 'BIN-01').toString().trim();
    if (!Number.isFinite(batteryCount) || batteryCount <= 0) {
      return res.status(400).json({ success: false, error: 'batteryCount must be a positive number' });
    }

    const generatedCode = await generateUniqueCode();
    const expectedPoints = calculatePoints(batteryCount);

    const userRef = db.collection('users').doc(uid);
    const depositRef = db.collection('deposits').doc();

    // Expire previous pending deposits for this user (only one active code at a time)
    const prevPending = await db
      .collection('deposits')
      .where('userId', '==', uid)
      .where('status', '==', 'pending')
      .get();

    await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists) {
        tx.set(userRef, {
          uid,
          name: req.user.name || req.user.email || req.user.phone_number || 'Eco User',
          email: req.user.email || null,
          phone: req.user.phone_number || null,
          totalPoints: 0,
          createdAt: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      prevPending.forEach((doc) => tx.update(doc.ref, { status: 'expired' }));

      tx.set(depositRef, {
        userId: uid,
        binId,
        batteryCount,
        expectedPoints,
        pointsEarned: 0,
        generatedCode,
        status: 'pending',
        active: true,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    res.json({
      success: true,
      deposit: {
        id: depositRef.id, userId: uid, binId, batteryCount,
        expectedPoints, generatedCode, status: 'pending'
      }
    });
  } catch (err) { next(err); }
});

/**
 * POST /api/sensor-data
 * Body: { code, detectedCount, deviceId? }
 * Smart bin reports actual battery count detected. Verifies the matching pending
 * deposit, credits points (computed from sensor count), and stores a sensor event.
 *
 * Open endpoint (devices won't have user tokens). Use a shared device key in prod.
 */
router.post('/sensor-data', async (req, res, next) => {
  try {
    const { code, binId, detectedCount, deviceId } = req.body || {};

    // Always log raw event for audit
    const eventRef = await db.collection('sensorEvents').add({
      code: code || null,
      binId: binId || null,
      detectedCount: detectedCount ?? null,
      deviceId: deviceId || null,
      receivedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    if (!Number.isFinite(Number(detectedCount))) {
      return res.json({ success: true, eventId: eventRef.id, verified: false, message: 'Logged (no count).' });
    }
    if (!code && !binId) {
      return res.json({ success: true, eventId: eventRef.id, verified: false, message: 'Logged (no code/binId).' });
    }

    const detected = Number(detectedCount);

    // Match by code if provided, else by binId (oldest pending wins, max 10 min old)
    let q = db.collection('deposits').where('status', '==', 'pending');
    if (code)  q = q.where('generatedCode', '==', code).limit(1);
    else       q = q.where('binId', '==', binId).orderBy('timestamp', 'asc').limit(1);
    const found = await q.get();

    if (found.empty) {
      return res.status(404).json({ success: false, error: 'No pending deposit found' });
    }

    const depositDoc = found.docs[0];
    const deposit = depositDoc.data();

    // For binId match, ignore deposits older than 10 minutes
    if (!code && deposit.timestamp) {
      const ageMs = Date.now() - deposit.timestamp.toMillis();
      if (ageMs > 10 * 60 * 1000) {
        return res.status(410).json({ success: false, error: 'Pending deposit too old' });
      }
    }

    const userRef = db.collection('users').doc(deposit.userId);
    const points = calculatePoints(detected);

    await db.runTransaction(async (tx) => {
      tx.update(depositDoc.ref, {
        status: 'verified',
        active: false,
        detectedCount: detected,
        pointsEarned: points,
        verifiedAt: admin.firestore.FieldValue.serverTimestamp(),
        deviceId: deviceId || 'simulator'
      });
      tx.update(userRef, {
        totalPoints: admin.firestore.FieldValue.increment(points)
      });
    });

    res.json({
      success: true, verified: true, eventId: eventRef.id,
      depositId: depositDoc.id, pointsCredited: points, detectedCount: detected
    });
  } catch (err) { next(err); }
});

/**
 * GET /api/points/:userId
 */
router.get('/points/:userId', verifyFirebaseToken, async (req, res, next) => {
  try {
    if (req.user.uid !== req.params.userId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const snap = await db.collection('users').doc(req.params.userId).get();
    if (!snap.exists) return res.status(404).json({ success: false, error: 'User not found' });
    res.json({ success: true, totalPoints: snap.data().totalPoints || 0 });
  } catch (err) { next(err); }
});

module.exports = router;
