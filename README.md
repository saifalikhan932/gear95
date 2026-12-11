# Gear95 — Free Online & Cross-Platform PDF Editor

**Gear95** is a 100% client-side PDF editor, document scanner, offline OCR toolkit, and SaaS subscription platform running across **Web**, **Windows (.exe)**, **macOS (.dmg)**, **Android (.apk / .aab)**, and **iOS**.

---

## Features
- **True Inline Text Editing** with automatic canvas background color matching
- **In-Place Photo Replacement** with auto-crop, zoom/pan, corner radius, and brightness/contrast
- **Camera Document Scanner** with Auto-Enhance & B&W filters
- **Offline OCR (English & Hindi)** powered by `tesseract.js`
- **Signatures Vault** (Draw, Type, Upload & Save for 1-tap reuse)
- **25+ All-in-One PDF Tools** (PDF to Word, JPG/PNG, Excel CSV, Merge, Split, Compress, AES-256 Protect/Unlock, Redact)
- **SaaS Auth, Single-Device Lock & ₹19/Month Pro Paywall** via Firebase Auth + Firestore + Razorpay
- **Real-Time Admin Dashboard** (`/admin` or 5-tap `v1.0.0` version badge with PIN `9595`)

---

## Environment Setup (`.env`)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. **Firebase Setup**:
   - Create a project in [Firebase Console](https://console.firebase.google.com/).
   - Enable **Authentication** → **Email/Password** and **Google** sign-in providers.
   - Create a **Cloud Firestore** database with `users` and `payments` collections.
   - Copy your Firebase Web App credentials into `.env`:
     - `VITE_FIREBASE_API_KEY`
     - `VITE_FIREBASE_AUTH_DOMAIN`
     - `VITE_FIREBASE_PROJECT_ID`
     - `VITE_FIREBASE_STORAGE_BUCKET` (optional)
     - `VITE_FIREBASE_MESSAGING_SENDER_ID` (optional)
     - `VITE_FIREBASE_APP_ID` (optional)
   - Recommended Firestore Security Rules:
     ```js
     rules_version = '2';
     service cloud.firestore {
       match /databases/{database}/documents {
         match /users/{userId} {
           allow read, write: if request.auth != null;
         }
         match /payments/{paymentId} {
           allow read, create: if request.auth != null;
         }
       }
     }
     ```
3. **Razorpay Setup**:
   - Create an account in [Razorpay Dashboard](https://dashboard.razorpay.com/).
   - Generate your **Key ID** (`rzp_test_...` or `rzp_live_...`) and set:
     - `VITE_RAZORPAY_KEY_ID=rzp_test_...`
   - If `VITE_RAZORPAY_KEY_ID` is omitted, the upgrade modal automatically exposes **Test / Demo Unlock** for local QA.

---

## Scripts

```bash
# Start local dev server
npm run dev

# Production web build
npm run build

# Build Windows NSIS installer (release/Gear95-Setup.exe)
npm run electron:build

# Build macOS arm64 DMG (release/Gear95.dmg)
npm run electron:build:mac

# Sync Capacitor Android / iOS projects
npm run android:sync
npm run ios:sync
```

## Admin Dashboard Access
- **Web**: Visit `/admin` and enter PIN `9595`.
- **Mobile (Android / iOS)**: Open the **About** tab and tap the `v1.0.0` badge **5 times**, then enter PIN `9595`.
