/**
 * routes/admin.js
 * Admin-only endpoints. A user is admin if a doc exists at /admins/{uid}.
 *
 * Bootstrap your first admin:
 *   1) Sign in once in the web app (creates your /users/{uid} doc).
 *   2) In Firebase Console -> Firestore -> create collection `admins` ->
 *      add a document with ID = your uid, any fields (e.g. note: "owner").
 *   3) Refresh /admin.html
 */
const express = require('express');
const router = express.Router();

const { admin, db } = require('../firebaseAdmin');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');

async function requireAdmin(req, res, next) {
  try {
    const snap = await db.collection('admins').doc(req.user.uid).get();
    if (!snap.exists) return res.status(403).json({ success: false, error: 'Admin only' });
    next();
  } catch (err) { next(err); }
}

/**
 * POST /api/admin/self-register   { code }
 * Promotes the signed-in user to admin if the code matches ADMIN_SIGNUP_CODE.
 * No prior admin needed — used for the first admin and any invitee.
 * (This route is intentionally BEFORE the requireAdmin middleware below.)
 */
router.post('/self-register', verifyFirebaseToken, async (req, res, next) => {
  try {
    const { code } = req.body || {};
    const expected = process.env.ADMIN_SIGNUP_CODE;
    if (!expected) {
      return res.status(500).json({ success: false, error: 'ADMIN_SIGNUP_CODE not set on server' });
    }
    if (!code || code !== expected) {
      return res.status(403).json({ success: false, error: 'Invalid admin code' });
    }
    await db.collection('admins').doc(req.user.uid).set({
      grantedBy: 'self-register',
      grantedAt: admin.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    res.json({ success: true });
  } catch (err) { next(err); }
});

// All routes below require auth + admin role
router.use(verifyFirebaseToken, requireAdmin);

/* GET /api/admin/check  -> 200 if caller is admin */
router.get('/check', (_req, res) => res.json({ success: true, admin: true }));

/* GET /api/admin/stats */
router.get('/stats', async (_req, res, next) => {
  try {
    const [usersSnap, depositsSnap, redemptionsSnap, sensorSnap] = await Promise.all([
      db.collection('users').get(),
      db.collection('deposits').get(),
      db.collection('redemptions').get(),
      db.collection('sensorEvents').get()
    ]);

    let totalBatteries = 0, pointsIssued = 0, verified = 0, pending = 0;
    depositsSnap.forEach((d) => {
      const x = d.data();
      if (x.status === 'verified') {
        verified++;
        totalBatteries += x.detectedCount || x.batteryCount || 0;
        pointsIssued += x.pointsEarned || 0;
      } else if (x.status === 'pending') pending++;
    });

    let pointsSpent = 0;
    redemptionsSnap.forEach((r) => { pointsSpent += r.data().cost || 0; });

    res.json({
      success: true,
      stats: {
        users: usersSnap.size,
        deposits: depositsSnap.size,
        depositsVerified: verified,
        depositsPending: pending,
        batteriesCollected: totalBatteries,
        pointsIssued,
        redemptions: redemptionsSnap.size,
        pointsSpent,
        sensorEvents: sensorSnap.size
      }
    });
  } catch (err) { next(err); }
});

/* GET /api/admin/users */
router.get('/users', async (_req, res, next) => {
  try {
    const snap = await db.collection('users').orderBy('createdAt', 'desc').limit(200).get();
    const users = snap.docs.map((d) => {
      const x = d.data();
      return {
        uid: d.id,
        name: x.name, email: x.email, phone: x.phone,
        totalPoints: x.totalPoints || 0,
        createdAt: x.createdAt ? x.createdAt.toMillis() : null
      };
    });
    res.json({ success: true, users });
  } catch (err) { next(err); }
});

/* GET /api/admin/deposits */
router.get('/deposits', async (_req, res, next) => {
  try {
    const snap = await db.collection('deposits').orderBy('timestamp', 'desc').limit(200).get();
    const deposits = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id, ...x,
        timestamp: x.timestamp ? x.timestamp.toMillis() : null,
        verifiedAt: x.verifiedAt ? x.verifiedAt.toMillis() : null
      };
    });
    res.json({ success: true, deposits });
  } catch (err) { next(err); }
});

/* GET /api/admin/redemptions */
router.get('/redemptions', async (_req, res, next) => {
  try {
    const snap = await db.collection('redemptions').orderBy('createdAt', 'desc').limit(200).get();
    const redemptions = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, createdAt: x.createdAt ? x.createdAt.toMillis() : null };
    });
    res.json({ success: true, redemptions });
  } catch (err) { next(err); }
});

/* GET /api/admin/sensor-events */
router.get('/sensor-events', async (_req, res, next) => {
  try {
    const snap = await db.collection('sensorEvents').orderBy('receivedAt', 'desc').limit(200).get();
    const events = snap.docs.map((d) => {
      const x = d.data();
      return { id: d.id, ...x, receivedAt: x.receivedAt ? x.receivedAt.toMillis() : null };
    });
    res.json({ success: true, events });
  } catch (err) { next(err); }
});

/* POST /api/admin/redemptions/:id/fulfill   { status: 'fulfilled' | 'cancelled' } */
router.post('/redemptions/:id/fulfill', async (req, res, next) => {
  try {
    const status = req.body.status || 'fulfilled';
    await db.collection('redemptions').doc(req.params.id).update({
      status,
      fulfilledAt: admin.firestore.FieldValue.serverTimestamp(),
      fulfilledBy: req.user.uid
    });
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* POST /api/admin/grant   { uid }   Make another user an admin */
router.post('/grant', async (req, res, next) => {
  try {
    const { uid } = req.body || {};
    if (!uid) return res.status(400).json({ success: false, error: 'uid required' });
    await db.collection('admins').doc(uid).set({
      grantedBy: req.user.uid,
      grantedAt: admin.firestore.FieldValue.serverTimestamp()
    });
    res.json({ success: true });
  } catch (err) { next(err); }
});

/* ---------- INSIGHTS: bins, alerts, timeseries, activity, leaderboard ---------- */

const BIN_CAPACITY = 50; // batteries per bin before "full"

router.get('/insights', async (_req, res, next) => {
  try {
    const [depositsSnap, sensorSnap, usersSnap, redemptionsSnap, resetsSnap] =
      await Promise.all([
        db.collection('deposits').orderBy('timestamp', 'desc').limit(500).get(),
        db.collection('sensorEvents').orderBy('receivedAt', 'desc').limit(500).get(),
        db.collection('users').get(),
        db.collection('redemptions').orderBy('createdAt', 'desc').limit(200).get(),
        db.collection('binResets').get().catch(() => ({ docs: [] }))
      ]);

    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    // ---- Bin resets (last empty time per bin) ----
    const lastReset = {};
    resetsSnap.docs.forEach((d) => {
      const x = d.data();
      if (x.resetAt && (!lastReset[x.binId] || x.resetAt.toMillis() > lastReset[x.binId])) {
        lastReset[x.binId] = x.resetAt.toMillis();
      }
    });

    // ---- Bins aggregation ----
    const bins = {};
    depositsSnap.docs.forEach((d) => {
      const x = d.data();
      const id = x.binId || 'BIN-?';
      if (!bins[id]) bins[id] = {
        binId: id, batteriesSinceReset: 0, totalBatteries: 0,
        deposits: 0, lastDepositAt: null, lastSensorAt: null, mismatches: 0
      };
      bins[id].deposits++;
      const ts = x.timestamp ? x.timestamp.toMillis() : 0;
      if (ts > (bins[id].lastDepositAt || 0)) bins[id].lastDepositAt = ts;

      if (x.status === 'verified') {
        const count = x.detectedCount || x.batteryCount || 0;
        bins[id].totalBatteries += count;
        if ((!lastReset[id]) || ts >= lastReset[id]) {
          bins[id].batteriesSinceReset += count;
        }
        if (x.detectedCount != null && x.batteryCount != null
            && Math.abs(x.detectedCount - x.batteryCount) >= 2) {
          bins[id].mismatches++;
        }
      }
    });

    sensorSnap.docs.forEach((s) => {
      const x = s.data();
      const id = x.binId || 'BIN-?';
      if (!bins[id]) bins[id] = {
        binId: id, batteriesSinceReset: 0, totalBatteries: 0,
        deposits: 0, lastDepositAt: null, lastSensorAt: null, mismatches: 0
      };
      const ts = x.receivedAt ? x.receivedAt.toMillis() : 0;
      if (ts > (bins[id].lastSensorAt || 0)) bins[id].lastSensorAt = ts;
    });

    const binsArr = Object.values(bins).map((b) => {
      const fill = Math.min(100, Math.round((b.batteriesSinceReset / BIN_CAPACITY) * 100));
      const idleHrs = b.lastSensorAt ? (now - b.lastSensorAt) / (1000 * 60 * 60) : null;
      let status = 'ok';
      if (fill >= 90) status = 'full';
      else if (fill >= 70) status = 'high';
      else if (idleHrs != null && idleHrs > 24) status = 'idle';
      else if (!b.lastSensorAt) status = 'never-seen';
      return { ...b, capacity: BIN_CAPACITY, fillPercent: fill, status };
    }).sort((a, b) => b.fillPercent - a.fillPercent);

    // ---- Alerts ----
    const alerts = [];
    binsArr.forEach((b) => {
      if (b.status === 'full')
        alerts.push({ severity: 'danger', icon: '🚨',
          msg: `${b.binId} is full (${b.fillPercent}%)`, ts: now });
      else if (b.status === 'high')
        alerts.push({ severity: 'warn', icon: '⚠️',
          msg: `${b.binId} is ${b.fillPercent}% full — schedule pickup`, ts: now });
      if (b.status === 'idle')
        alerts.push({ severity: 'warn', icon: '📡',
          msg: `${b.binId} has been silent for >24h`, ts: now });
      if (b.mismatches >= 3)
        alerts.push({ severity: 'warn', icon: '🤔',
          msg: `${b.binId} has ${b.mismatches} count mismatches (possible tampering)`, ts: now });
    });

    // Stale pending deposits
    let stalePending = 0;
    depositsSnap.docs.forEach((d) => {
      const x = d.data();
      if (x.status === 'pending' && x.timestamp) {
        if (now - x.timestamp.toMillis() > 30 * 60 * 1000) stalePending++;
      }
    });
    if (stalePending > 0) alerts.push({
      severity: 'warn', icon: '⏳',
      msg: `${stalePending} pending deposit(s) older than 30 minutes`, ts: now
    });

    // ---- Time series (last 7 days verified deposits) ----
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now - i * dayMs);
      const key = d.toISOString().slice(0, 10);
      days.push({ date: key, label: d.toLocaleDateString(undefined, { weekday: 'short' }),
                  deposits: 0, batteries: 0, points: 0 });
    }
    const dayIdx = Object.fromEntries(days.map((d, i) => [d.date, i]));
    depositsSnap.docs.forEach((d) => {
      const x = d.data();
      if (x.status !== 'verified' || !x.timestamp) return;
      const k = new Date(x.timestamp.toMillis()).toISOString().slice(0, 10);
      const i = dayIdx[k];
      if (i == null) return;
      days[i].deposits++;
      days[i].batteries += x.detectedCount || x.batteryCount || 0;
      days[i].points += x.pointsEarned || 0;
    });

    // ---- Leaderboard ----
    const leaderboard = usersSnap.docs
      .map((d) => {
        const x = d.data();
        return { uid: d.id, name: x.name || '—', points: x.totalPoints || 0 };
      })
      .sort((a, b) => b.points - a.points)
      .slice(0, 10);

    // ---- Recent activity (merge & sort) ----
    const activity = [];
    depositsSnap.docs.slice(0, 20).forEach((d) => {
      const x = d.data();
      activity.push({
        type: 'deposit',
        icon: x.status === 'verified' ? '✅' : (x.status === 'pending' ? '⏳' : '⏹'),
        ts: x.timestamp ? x.timestamp.toMillis() : 0,
        msg: `${x.status} · ${x.batteryCount} batt @ ${x.binId || '?'} · ${x.generatedCode}`,
        userId: x.userId
      });
    });
    redemptionsSnap.docs.slice(0, 20).forEach((d) => {
      const x = d.data();
      activity.push({
        type: 'redemption', icon: '🎁',
        ts: x.createdAt ? x.createdAt.toMillis() : 0,
        msg: `redeemed ${x.rewardName} (${x.cost} pts) · ${x.redeemCode}`,
        userId: x.userId
      });
    });
    sensorSnap.docs.slice(0, 20).forEach((d) => {
      const x = d.data();
      activity.push({
        type: 'sensor', icon: '📡',
        ts: x.receivedAt ? x.receivedAt.toMillis() : 0,
        msg: `${x.binId || '?'} reported ${x.detectedCount ?? '?'} batteries (${x.deviceId || '—'})`
      });
    });
    activity.sort((a, b) => b.ts - a.ts);

    res.json({
      success: true,
      capacity: BIN_CAPACITY,
      bins: binsArr,
      alerts,
      timeseries: days,
      leaderboard,
      activity: activity.slice(0, 30)
    });
  } catch (err) { next(err); }
});

/* POST /api/admin/bins/:binId/empty   Reset a bin's level after pickup */
router.post('/bins/:binId/empty', async (req, res, next) => {
  try {
    await db.collection('binResets').add({
      binId: req.params.binId,
      resetAt: admin.firestore.FieldValue.serverTimestamp(),
      resetBy: req.user.uid
    });
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
