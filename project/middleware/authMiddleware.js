/**
 * middleware/authMiddleware.js
 * Verifies a Firebase ID token sent in the Authorization header:
 *   Authorization: Bearer <ID_TOKEN>
 *
 * On success, attaches req.user = { uid, ...decoded }.
 */
const { admin } = require('../firebaseAdmin');

async function verifyFirebaseToken(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ success: false, error: 'Missing Bearer token' });
    }

    const token = match[1];
    const decoded = await admin.auth().verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    console.error('[auth] Token verification failed:', err.message);
    return res.status(401).json({ success: false, error: 'Invalid or expired token' });
  }
}

module.exports = { verifyFirebaseToken };
