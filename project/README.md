# 🔋 BatteryLoop — Smart Battery Recycling Reward System (MVP)

A complete MVP web app where users scan a QR code on a smart battery bin, sign in (Google or Phone OTP), deposit batteries, earn reward points, and receive a fresh deposit code each time.

**Stack:** Vanilla HTML/CSS/JS · Node.js + Express · Firebase Auth · Firestore

---

## ✨ Features

- QR-friendly login page (just point the QR to `https://your-host/`)
- Firebase **Google Sign-In** + **Phone OTP** (first-time only, persistent sessions)
- Dashboard with name, total points, deposit form, history, latest code
- **Points engine:** 1–2 → 10 · 3–5 → 25 · 6–10 → 60 (graceful for >10)
- **Dynamic codes:** unique `BATxxxx` per deposit; previous codes invalidated
- Firestore collections: `users`, `deposits` (+ `sensorEvents`)
- REST APIs: `POST /api/deposit`, `GET /api/history/:userId`, `GET /api/points/:userId`, `POST /api/sensor-data`
- Real-time points/history (Firestore `onSnapshot`)
- Toasts, loading spinner, mobile responsive, **dark mode toggle**

---

## 📁 Project Structure

```
project/
├── public/
│   ├── index.html       # Login page
│   ├── dashboard.html   # User dashboard
│   ├── style.css
│   ├── firebase.js      # Frontend Firebase init + apiFetch helper
│   ├── auth.js          # Login logic
│   └── app.js           # Dashboard logic
├── routes/
│   ├── auth.js          # /api/auth/*
│   ├── deposit.js       # /api/deposit, /api/points/:userId, /api/sensor-data
│   └── history.js       # /api/history/:userId
├── middleware/
│   └── authMiddleware.js
├── utils/
│   └── points.js        # calculatePoints, generateDepositCode
├── firebaseAdmin.js     # Firebase Admin init
├── server.js
├── package.json
├── .env.example
└── README.md
```

---

## 🛠️ Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Create a Firebase project

1. Go to <https://console.firebase.google.com/> → **Add project**.
2. **Build → Authentication → Get started**:
   - Enable **Google** provider.
   - Enable **Phone** provider. (Add a test number while developing if you like.)
3. **Build → Firestore Database → Create database** (start in *production* mode).
4. **Project Settings → General → Your apps → Add a Web App**, copy the `firebaseConfig` object.

### 3. Configure the **frontend**

Open `public/firebase.js` and replace the `firebaseConfig` object with the values you copied:

```js
export const firebaseConfig = {
  apiKey: "…",
  authDomain: "…",
  projectId: "…",
  storageBucket: "…",
  messagingSenderId: "…",
  appId: "…"
};
```

> Add `localhost` to **Authentication → Settings → Authorized domains** (it's there by default).

### 4. Configure the **backend**

1. **Project Settings → Service Accounts → Generate new private key**, save the JSON as `serviceAccountKey.json` in the project root.
2. Copy `.env.example` → `.env`:
   ```
   PORT=3000
   GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json
   ```

> ⚠️ Never commit `serviceAccountKey.json` or `.env`. They are git-ignored.

### 5. Firestore security rules (recommended starter)

In **Firestore → Rules**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} {
      allow read, update: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null;
    }
    match /deposits/{id} {
      allow read: if request.auth != null && request.auth.uid == resource.data.userId;
      // Writes happen server-side via Admin SDK (rules don't apply there).
      allow write: if false;
    }
  }
}
```

The Admin SDK on the server bypasses rules, so writes via `/api/deposit` keep working.

### 6. Run locally

```bash
npm run dev    # nodemon
# or
npm start
```

Open **<http://localhost:3000>**.

---

## 📡 API Reference

All authenticated endpoints expect `Authorization: Bearer <Firebase ID token>`.

| Method | Path | Description |
|-------|------|-------------|
| POST  | `/api/auth/sync` | Create/fetch the `users` doc for the signed-in user |
| GET   | `/api/auth/me` | Current user profile |
| POST  | `/api/deposit` | Body `{ batteryCount }` → calculates points, creates deposit, invalidates old codes |
| GET   | `/api/points/:userId` | Total reward points |
| GET   | `/api/history/:userId` | Last 50 deposits |
| POST  | `/api/sensor-data` | Stub for future ESP32 integration |
| GET   | `/api/health` | Liveness probe |

### Example — create a deposit

```bash
curl -X POST http://localhost:3000/api/deposit \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"batteryCount": 4}'
```

```json
{
  "success": true,
  "deposit": {
    "id": "…",
    "userId": "…",
    "batteryCount": 4,
    "pointsEarned": 25,
    "generatedCode": "BAT4832",
    "active": true,
    "timestamp": 1715300000000
  }
}
```

---

## 🔌 Hardware integration (future)

`POST /api/sensor-data` is a placeholder for an ESP32 publishing detection events:

```json
{ "binId": "BIN-01", "detectedCount": 3, "deviceId": "esp32-aa:bb:cc" }
```

Currently events are stored in `sensorEvents` for later processing.

---

## 🧱 QR Code

Generate a QR pointing to your deployed URL (e.g. `https://batteryloop.example.com/`) and stick it on the bin. Users land directly on the login page.

---

## 🚀 Deploy notes

- Any Node host works (Render, Railway, Fly.io, a VM, etc.).
- Set the env vars `PORT` and `GOOGLE_APPLICATION_CREDENTIALS` (or paste the JSON contents into a secret and write it to disk on boot).
- Add your production domain to **Firebase Auth → Authorized domains**.

---

## 📜 License

MIT — have fun, recycle responsibly ♻️
