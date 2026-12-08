# NEXORA — Firebase Setup & Operations Guide

This guide documents the complete Firebase backend configured for **NEXORA** across **React Web** and **Native Android**, unified inside **one** Firebase project (`nexora-messaging-app`) while remaining strictly on the **Free (Spark) plan** for all cloud resources.

---

## 1. Unified Firebase Project Summary

| Resource | Configuration | Status / Billing Tier |
| :--- | :--- | :--- |
| **Firebase Project** | `NEXORA` (`nexora-messaging-app`, #`922224501052`) | Active — Free Spark Plan |
| **React Web App** | `NEXORA Web` (`1:922224501052:web:bd1a7e18a5871199b3fe39`) | Registered & Live on Vercel |
| **Native Android App** | `NEXORA Android` (`1:922224501052:android:94540f906f9ac1f7b3fe39`, `com.nexora.messaging`) | Registered (`android/app/google-services.json`) |
| **Cloud Firestore** | `(default)` in `asia-south1` (Standard) | Provisioned; Phase 6 hardened rules & indexes deployed (Free) |
| **Realtime Database** | `nexora-messaging-app-default-rtdb` in `asia-southeast1` | Provisioned; Phase 6 hardened rules deployed (Free) |
| **RTDB URL** | `https://nexora-messaging-app-default-rtdb.asia-southeast1.firebasedatabase.app` | Active |
| **Firebase Authentication** | Email/Password + Email Verification + Password Reset | Wired in Web & Android; enable provider in Console (Free) |
| **Firebase Cloud Messaging** | Web SW (`/firebase-messaging-sw.js`) + Android `NexoraMessagingService` | Wired; generate Web VAPID key in Console (Free) |
| **Firebase App Check** | Web (`ReCaptchaV3Provider`) + Android (`PlayIntegrity` / `Debug`) | Wired in both clients; register providers in Console (Free) |
| **Firebase Storage** | `storage.rules` (avatars, group icons, immutable chat media) | Tested in local Emulator Suite (Cloud bucket requires Blaze) |
| **Cloud Functions v2** | `functions/src/index.ts` (Node 22, modular `firebase-admin` v13) | Built & tested in local Emulator Suite (Cloud deploy requires Blaze) |

Firebase Console: https://console.firebase.google.com/project/nexora-messaging-app/overview

---

## 2. One-Time Free-Tier Console Actions (No Billing Required)

Complete these free steps in Firebase Console to activate cloud sign-in, Web Push, and App Check on your live Vercel deployment (`https://nexora-messaging-tau.vercel.app`):

### A. Enable Firebase Authentication & Authorized Domains
1. Open https://console.firebase.google.com/project/nexora-messaging-app/authentication and click **Get started**.
2. Under **Sign-in method**, enable **Email/Password** (free on Spark).
3. Under **Settings → Authorized domains**, click **Add domain** and add:
   - `nexora-messaging-tau.vercel.app`
   - *(Any custom domain you later connect in Vercel)*

### B. Generate FCM Web Push VAPID Key
1. Open https://console.firebase.google.com/project/nexora-messaging-app/settings/cloudmessaging.
2. Under **Web configuration → Web Push certificates**, click **Generate key pair**.
3. Copy the public key and add it as `VITE_FIREBASE_VAPID_KEY` in `web/.env.local` (for local cloud testing) and in **Vercel → Project Settings → Environment Variables** (Production), then redeploy.

### C. Register Firebase App Check Providers
1. Open https://console.firebase.google.com/project/nexora-messaging-app/appcheck.
2. **Web (`NEXORA Web`):** Register a **reCAPTCHA v3** site key and store it in `VITE_FIREBASE_APP_CHECK_SITE_KEY` (local `.env.local` and Vercel Production env vars).
3. **Android (`NEXORA Android`):**
   - For release APKs: Register your Play Store / release **SHA-256** certificate fingerprint under **Project Settings → NEXORA Android** and bind **Play Integrity** in App Check.
   - For debug builds: Register the debug token logged by `DebugAppCheckProviderFactory` under **App Check → Apps → Manage debug tokens**.
4. Refresh `android/app/google-services.json` after adding Android fingerprints:
   ```powershell
   firebase apps:sdkconfig ANDROID 1:922224501052:android:94540f906f9ac1f7b3fe39 --project nexora-messaging-app --out android/app/google-services.json
   ```

---

## 3. Paid (Blaze) Services — Intentionally Not Enabled

To honor your Spark-only guardrail, **no billing account or paid service was enabled**:
- **Cloud Storage (`storage.rules`):** Fully implemented and verified against the local Storage Emulator (`127.0.0.1:9199`). Cloud Storage bucket creation on new Firebase projects requires Blaze.
- **Cloud Functions v2 (`functions/src/index.ts`):** Compiled and verified end-to-end against the local Functions Emulator (`127.0.0.1:5001`). Cloud Functions deployment requires Blaze.

> [!WARNING]
> While on the free Spark plan, **always deploy Firebase config using `npm run deploy:free`** (`firebase deploy --only firestore:rules,firestore:indexes,database`) rather than bare `firebase deploy`.

---

## 4. Local Firebase Emulator Suite

Run **Auth, Firestore, Realtime Database, Storage, and Cloud Functions** locally at zero cost:

| Emulator | Local Host & Port (Web / Node) | Android AVD Host & Port |
| :--- | :--- | :--- |
| **Emulator UI** | `http://127.0.0.1:4000` | — |
| **Authentication** | `127.0.0.1:9099` | `10.0.2.2:9099` |
| **Cloud Firestore** | `127.0.0.1:8080` | `10.0.2.2:8080` |
| **Realtime Database** | `127.0.0.1:9000` | `10.0.2.2:9000` |
| **Firebase Storage** | `127.0.0.1:9199` | `10.0.2.2:9199` |
| **Cloud Functions** | `127.0.0.1:5001` | `10.0.2.2:5001` |

### Essential Commands (PowerShell)

```powershell
# Compile Cloud Functions v2 TypeScript
npm run functions:build

# Start full Emulator Suite (persisting local data in ./emulator-data)
npm run emulators:start

# Start a clean ephemeral Emulator Suite
npm run emulators:start:fresh

# Start specific emulators in PowerShell (always quote comma-separated lists)
firebase emulators:start --only "auth,firestore,database,storage" --project nexora-messaging-app

# Run automated verification suites (wait ~5s between runs for Windows port release)
npm run test:rules       # Hardened Firestore, RTDB & Storage rules (8/8)
npm run test:auth        # Registration, unique usernames, login, reset
npm run test:messaging   # Private chats, real-time messaging, pagination, edit/delete
npm run test:phase45     # Multi-device presence, typing, cursors, blocking, groups, media
npm run test:phase6      # Multi-device FCM filtering, token pruning & trusted callables

# Deploy ONLY verified free-tier Firestore rules/indexes & RTDB rules
npm run deploy:free
```

---

## 5. Security Rules Verification Policy

- Always run `npm run test:rules` and confirm **all 8/8 suites pass** before executing `npm run deploy:free`.
- See [SECURITY_REPORT.md](./SECURITY_REPORT.md) for the complete Phase 6 adversarial test breakdown and secret-scan results.
