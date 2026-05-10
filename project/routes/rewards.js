/**
 * routes/rewards.js
 * Reward catalog + redemption.
 *
 * GET  /api/rewards              -> list catalog
 * POST /api/rewards/redeem       -> redeem a reward (deducts points)
 * GET  /api/rewards/redemptions  -> current user's redemptions
 */
const express = require('express');
const router = express.Router();

const { admin, db } = require('../firebaseAdmin');
const { verifyFirebaseToken } = require('../middleware/authMiddleware');

// Static catalog. In production, store in Firestore /rewards.
const REWARDS = [
  { id: 'coffee',      name: 'Free Coffee',         cost: 50,  icon: '☕', desc: 'Hot drink at partner cafés' },
  { id: 'voucher-100', name: '₹100 Shop Voucher',   cost: 100, icon: '🎟️', desc: 'Use at any partner store' },
  { id: 'tree',        name: 'Plant a Tree',        cost: 150, icon: '🌳', desc: 'We plant a sapling in your name' },
  { id: 'movie',       name: 'Movie Ticket',        cost: 250, icon: '🎬', desc: 'Single ticket, weekdays' },
  { id: 'voucher-500', name: '₹500 Mega Voucher',   cost: 500, icon: '🎁', desc: 'Big spender bonus' },
  { id: 'tshirt',      name: 'BatteryLoop T-Shirt', cost: 750, icon: '👕', desc: 'Limited edition organic cotton' }
];

function generateRedeemCode() {
  return 'RWD' + Math.floor(1000 + Math.random() * 9000);
}

router.get('/', (_req, res) => {
  res.json({ success: true, rewards: REWARDS });
});

router.post('/redeem', verifyFirebaseToken, async (req, res, next) => {
  try {
    const uid = req.user.uid;
    const { rewardId } = req.body;
    const reward = REWARDS.find((r) => r.id === rewardId);
    if (!reward) return res.status(400).json({ success: false, error: 'Unknown reward' });

    const userRef = db.collection('users').doc(uid);
    const redemptionRef = db.collection('redemptions').doc();
    const redeemCode = generateRedeemCode();

    await db.runTransaction(async (tx) => {
      const snap = await tx.get(userRef);
      if (!snap.exists) throw new Error('User profile missing');
      const points = snap.data().totalPoints || 0;
      if (points < reward.cost) {
        const err = new Error(`Need ${reward.cost - points} more points`);
        err.status = 400;
        throw err;
      }
      tx.update(userRef, {
        totalPoints: admin.firestore.FieldValue.increment(-reward.cost)
      });
      tx.set(redemptionRef, {
        userId: uid,
        rewardId: reward.id,
        rewardName: reward.name,
        cost: reward.cost,
        redeemCode,
        status: 'issued',
        createdAt: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    res.json({
      success: true,
      redemption: { id: redemptionRef.id, rewardId: reward.id, redeemCode, cost: reward.cost }
    });
  } catch (err) {
    next(err);
  }
});

router.get('/redemptions', verifyFirebaseToken, async (req, res, next) => {
  try {
    const snap = await db
      .collection('redemptions')
      .where('userId', '==', req.user.uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const redemptions = snap.docs.map((d) => {
      const data = d.data();
      return { id: d.id, ...data, createdAt: data.createdAt ? data.createdAt.toMillis() : null };
    });
    res.json({ success: true, redemptions });
  } catch (err) {
    next(err);
  }
});

module.exports = { router, REWARDS };
