/**
 * routes/history.js
 * GET /api/history/:userId
 * Returns the deposit history for the authenticated user (newest first).
 */
const express = require('express');
const router = express.Router();

const { db } = require('../firebaseAdmin');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');

router.get('/:userId', verifyFirebaseToken, async (req, res, next) => {
  try {
    if (req.user.uid !== req.params.userId) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const snap = await db
      .collection('deposits')
      .where('userId', '==', req.params.userId)
      .orderBy('timestamp', 'desc')
      .limit(50)
      .get();

    const deposits = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        timestamp: data.timestamp ? data.timestamp.toMillis() : null
      };
    });

    res.json({ success: true, deposits });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
