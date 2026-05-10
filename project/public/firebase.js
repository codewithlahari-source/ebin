/**
 * public/firebase.js
 * Frontend Firebase initialization (modular SDK via CDN).
 *
 * IMPORTANT: Replace `firebaseConfig` below with your own config from
 * Firebase Console -> Project Settings -> Your Apps -> Web App.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

// 🔧 REPLACE THESE VALUES with your Firebase web app config
export const firebaseConfig = {
  apiKey: "AIzaSyB8PQmV2IOS4iTaoyB3_4nP84eudQnXUDk",
  authDomain: "ebin-48296.firebaseapp.com",
  projectId: "ebin-48296",
  storageBucket: "ebin-48296.firebasestorage.app",
  messagingSenderId: "685772832710",
  appId: "1:685772832710:web:92eaf8902037010f4a7cc7"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Persist sessions across reloads/tabs
setPersistence(auth, browserLocalPersistence).catch((err) =>
  console.warn('Persistence error:', err)
);

/**
 * Helper: call backend with the Firebase ID token attached.
 */
export async function apiFetch(path, options = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Not authenticated');
  const token = await user.getIdToken();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
    ...(options.headers || {})
  };
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) {
    throw new Error(data.error || `Request failed: ${res.status}`);
  }
  return data;
}
