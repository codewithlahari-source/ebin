/**
 * public/auth.js
 * Login page logic: Google sign-in + Phone OTP.
 */
import { auth, apiFetch } from './firebase.js';
import {
  GoogleAuthProvider,
  signInWithPopup,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  onAuthStateChanged,
  signOut
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const $ = (id) => document.getElementById(id);
const toast = (msg, type = 'info') => {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast show ${type}`;
  setTimeout(() => (el.className = 'toast'), 2800);
};

/* ---------- Theme toggle ---------- */
const themeToggle = $('themeToggle');
const applyTheme = (t) => {
  document.documentElement.setAttribute('data-theme', t);
  themeToggle.textContent = t === 'dark' ? '☀️' : '🌙';
};
applyTheme(localStorage.getItem('theme') || 'light');
themeToggle.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('theme', next);
  applyTheme(next);
});

/* ---------- Tab switch ---------- */
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab + 'Tab').classList.add('active');
  });
});

/* ---------- Role selector ---------- */
let selectedRole = localStorage.getItem('loginRole') || 'user';
const renderRole = () => {
  document.querySelectorAll('.role').forEach((b) =>
    b.classList.toggle('active', b.dataset.role === selectedRole));
  $('adminCodeBox').classList.toggle('hidden', selectedRole !== 'admin');
};
renderRole();
document.querySelectorAll('.role').forEach((b) => {
  b.addEventListener('click', () => {
    selectedRole = b.dataset.role;
    localStorage.setItem('loginRole', selectedRole);
    renderRole();
  });
});

async function tryAdminUnlock() {
  const code = $('adminCode').value.trim();
  if (!code) return toast('Enter the admin invite code', 'error');
  try {
    await apiFetch('/api/admin/self-register', {
      method: 'POST', body: JSON.stringify({ code })
    });
    toast('Admin access granted', 'success');
    window.location.href = '/admin.html';
  } catch (err) {
    toast(err.message || 'Invalid admin code', 'error');
  }
}
$('submitAdminCode').addEventListener('click', tryAdminUnlock);

/* ---------- After sign-in: route by role ---------- */
async function postLoginRoute() {
  try {
    await apiFetch('/api/auth/sync', { method: 'POST', body: JSON.stringify({}) });
  } catch (e) { console.warn('sync failed:', e.message); }

  if (selectedRole !== 'admin') {
    window.location.href = '/dashboard.html';
    return;
  }

  // Admin path — check first
  try {
    await apiFetch('/api/admin/check');
    window.location.href = '/admin.html';
    return;
  } catch (_) { /* not yet admin — show code submit UI */ }

  // Reveal the code box + unlock button, don't auto-error
  $('adminCodeBox').classList.remove('hidden');
  $('submitAdminCode').classList.remove('hidden');

  const code = $('adminCode').value.trim();
  if (code) tryAdminUnlock();
}

let justSignedIn = false;

/* ---------- React to auth state ---------- */
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    $('alreadyPanel').classList.add('hidden');
    return;
  }
  if (justSignedIn) {
    postLoginRoute();
    return;
  }
  // Persistent session — show "Continue" panel so user can pick role first
  $('signedInAs').textContent = user.displayName || user.email || user.phoneNumber || 'User';
  $('alreadyPanel').classList.remove('hidden');
});

$('continueBtn').addEventListener('click', () => {
  justSignedIn = true;
  postLoginRoute();
});

$('signOutBtn').addEventListener('click', async () => {
  await signOut(auth);
  toast('Signed out', 'success');
});

/* ---------- Google ---------- */
$('googleSignIn').addEventListener('click', async () => {
  try {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
    justSignedIn = true;
    toast('Signed in!', 'success');
  } catch (err) {
    console.error(err);
    toast(err.message || 'Google sign-in failed', 'error');
  }
});

/* ---------- Phone OTP ---------- */
let confirmationResult = null;
let recaptchaVerifier = null;

function ensureRecaptcha() {
  if (!recaptchaVerifier) {
    recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
      size: 'invisible'
    });
  }
  return recaptchaVerifier;
}

$('sendOtpBtn').addEventListener('click', async () => {
  const phone = $('phoneInput').value.trim();
  if (!/^\+\d{8,15}$/.test(phone)) {
    return toast('Use international format, e.g. +9198…', 'error');
  }
  try {
    const verifier = ensureRecaptcha();
    confirmationResult = await signInWithPhoneNumber(auth, phone, verifier);
    $('phoneStep').classList.add('hidden');
    $('otpStep').classList.remove('hidden');
    toast('OTP sent', 'success');
  } catch (err) {
    console.error(err);
    toast(err.message || 'Could not send OTP', 'error');
  }
});

$('verifyOtpBtn').addEventListener('click', async () => {
  const code = $('otpInput').value.trim();
  if (!confirmationResult) return toast('Request OTP first', 'error');
  try {
    await confirmationResult.confirm(code);
    justSignedIn = true;
    toast('Verified!', 'success');
  } catch (err) {
    console.error(err);
    toast('Invalid OTP', 'error');
  }
});

$('resendBtn').addEventListener('click', () => {
  $('phoneStep').classList.remove('hidden');
  $('otpStep').classList.add('hidden');
  confirmationResult = null;
});
