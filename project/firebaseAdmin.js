/**
 * firebaseAdmin.js
 * Initializes Firebase Admin SDK using a service account.
 *
 * Set GOOGLE_APPLICATION_CREDENTIALS in .env to the path of your
 * serviceAccountKey.json downloaded from the Firebase console.
 */
const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

if (!admin.apps.length) {
  try {
    const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS
      ? path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS)
      : path.resolve(__dirname, 'serviceAccountKey.json');

    if (!fs.existsSync(credPath)) {
      console.warn(
        `[firebaseAdmin] Credentials file not found at ${credPath}. ` +
        `The server will start, but Firestore/Auth calls will fail until you add it.`
      );
      admin.initializeApp();
    } else {
      const serviceAccount = require(credPath);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: serviceAccount.project_id
      });
    }
  } catch (err) {
    console.error('[firebaseAdmin] Failed to initialize:', err);
    throw err;
  }
}

const db = admin.firestore();

module.exports = { admin, db };
