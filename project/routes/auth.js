/**
 * routes/auth.js
 * Endpoints related to user profile bootstrapping.
 *
 * Firebase handles the actual sign-in (Google / Phone OTP) on the client.
 * After a successful login, the client calls POST /api/auth/sync to ensure
 * a `users` document exists in Firestore.
 */
const express = require('express');
const router = express.Router();

const { admin, db } = require('../firebaseAdmin');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');

/**
 * POST /api/auth/sync
 * Creates the user doc if it doesn't exist, otherwise returns existing doc.
 * Body (optional): { name }
 */
router.post('/sync', verifyFirebaseToken, async (req, res, next) => {
  try {
    const { uid, phone_number, email, name } = req.user;
    const userRef = db.collection('users').doc(uid);
    const snap = await userRef.get();

    if (!snap.exists) {
      const newUser = {
        uid,
        name: req.body.name || name || email || phone_number || 'Eco User',
        email: email || null,
        phone: phone_number || null,
        totalPoints: 0,
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      };
      await userRef.set(newUser);
      return res.json({ success: true, created: true, user: { ...newUser, createdAt: Date.now() } });
    }

    return res.json({ success: true, created: false, user: snap.data() });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 */
router.get('/me', verifyFirebaseToken, async (req, res, next) => {
  try {
    const snap = await db.collection('users').doc(req.user.uid).get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, error: 'User profile not found. Call /sync first.' });
    }
    res.json({ success: true, user: snap.data() });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
