# NEXORA — Complete Firebase Backend Setup & Operations Guide

This guide documents the complete Firebase backend configured for the **NEXORA** messaging application across **React Web** and **Native Android**, strictly adhering to the **Free (Spark) plan** for all cloud resources.

---

## 1. Single Firebase Project Summary

Both platforms share **one** Firebase project (`nexora-messaging-app`):

| Resource | Value | Plan / Status |
| :--- | :--- | :--- |
| **Firebase Project Name** | `NEXORA` | Active (Spark — Free) |
| **Project ID** | `nexora-messaging-app` | Active |
| **Project Number** | `922224501052` | Active |
| **React Web App** | `NEXORA Web` (`1:922224501052:web:bd1a7e18a5871199b3fe39`) | Registered |
| **Native Android App** | `NEXORA Android` (`1:922224501052:android:94540f906f9ac1f7b3fe39`) | Registered (`com.nexora.messaging`) |
| **Cloud Firestore** | `(default)` in `asia-south1` (Standard edition) | Provisioned, rules & indexes tested & deployed (Free) |
| **Realtime Database** | `nexora-messaging-app-default-rtdb` in `asia-southeast1` | Provisioned, rules tested & deployed (Free) |
| **RTDB URL** | `https://nexora-messaging-app-default-rtdb.asia-southeast1.firebasedatabase.app` | Active |
| **Firebase Authentication** | Configured in client SDKs & Emulator Suite | Enable providers in Console (Free — see Section 2) |
| **Firebase Cloud Messaging (FCM)** | Web SW + Android Service configured | Generate Web VAPID key in Console (Free — see Section 2) |
| **Firebase Storage** | `storage.rules` + Emulator Suite configured & tested | Local Emulator only (Cloud bucket requires Blaze approval) |
| **Cloud Functions v2 (TypeScript)** | `functions/src/index.ts` compiled & Emulator ready | Local Emulator only (Cloud deploy requires Blaze approval) |

Firebase Console: https://console.firebase.google.com/project/nexora-messaging-app/overview

---

## 2. Manual Actions Requiring Your Approval / Console Action

### A. Required Free-Tier Console Steps (No Billing Needed)

1. **Enable Firebase Authentication Providers (Free on Spark)**
   - Open: https://console.firebase.google.com/project/nexora-messaging-app/authentication
   - Click **Get started**.
   - Under **Sign-in method**, enable:
     - **Email/Password** (Free)
     - **Google** (Free — choose your project support email and save)
   - *(Android Google Sign-In only)*: Add your Android debug and release **SHA-1** and **SHA-256** fingerprints in **Project Settings -> Your apps -> NEXORA Android -> Add fingerprint**, then refresh `android/app/google-services.json`:
     ```powershell
     firebase apps:sdkconfig ANDROID 1:922224501052:android:94540f906f9ac1f7b3fe39 --project nexora-messaging-app --out android/app/google-services.json
     ```
   - *Note:* Phone/SMS Authentication beyond test phone numbers requires the Blaze plan on newly created projects. Keep Email/Password and Google Sign-In to remain 100% free.

2. **Generate the FCM Web Push VAPID Key (Free on Spark)**
   - Open: https://console.firebase.google.com/project/nexora-messaging-app/settings/cloudmessaging
   - Under **Web configuration -> Web Push certificates**, click **Generate key pair**.
   - Copy the public key string and paste it into `web/.env.local`:
     ```env
     VITE_FIREBASE_VAPID_KEY=<your-generated-vapid-key>
     ```

3. **Verify Android Package Name (Optional)**
   - The registered Android package name is `com.nexora.messaging`.
   - If your native Android app uses a different `applicationId`, register it in the same project and replace `android/app/google-services.json`:
     ```powershell
     firebase apps:create ANDROID "NEXORA Android" -a <your.package.name> --project nexora-messaging-app
     ```

---

### B. Paid / Blaze-Plan Services Intentionally NOT Enabled or Deployed

Per your instruction (**only implement free services**), the following were **NOT** enabled or deployed in the cloud:

1. **Cloud Storage Bucket Provisioning (`firebase deploy --only storage`)**
   - Newly created Firebase projects require the **Blaze (pay-as-you-go)** plan to provision a default Cloud Storage bucket.
   - `storage.rules` is fully written and verified against the local **Storage Emulator** (`127.0.0.1:9199`) for free.
   - *Only if you later approve upgrading to Blaze:* Open **Storage -> Get started** in Firebase Console, then run `firebase deploy --only storage`.

2. **Cloud Functions Deployment (`firebase deploy --only functions`)**
   - Deploying Cloud Functions to Google Cloud requires the **Blaze** plan.
   - `functions/src/index.ts` (FCM push notifications, RTDB-to-Firestore presence mirror, user cleanup) is compiled and ready to run for free inside the **Firebase Emulator Suite** (`127.0.0.1:5001`).
   - *Only if you later approve upgrading to Blaze:* Upgrade in Firebase Console -> Usage and billing, then run `firebase deploy --only functions`.

> [!WARNING]
> While remaining on the free Spark plan, **always use `npm run deploy:free`** (`firebase deploy --only firestore:rules,firestore:indexes,database`) instead of bare `firebase deploy` so you never trigger Storage or Cloud Functions cloud deployments.

---

## 3. Repository File Structure

```text
e:\REAL TIME CHAT APP\
├── .firebaserc                                  # Default project alias -> nexora-messaging-app
├── .gitignore                                   # Blocks secrets, service account keys, logs, builds
├── firebase.json                                # Firestore, RTDB, Storage, Functions & Emulator Suite config
├── firestore.rules                              # Tested Cloud Firestore Security Rules
├── firestore.indexes.json                       # Composite Firestore indexes for NEXORA queries
├── database.rules.json                          # Tested Realtime Database rules (presence & typing)
├── storage.rules                                # Tested Storage rules (images, videos, audio, docs — local emulator)
├── package.json                                 # Root scripts (emulators, rules testing, free-tier deploy)
├── web/
│   ├── .env.example                             # Environment template for React/Vite
│   ├── .env.local                               # Real Web SDK config (gitignored; add VAPID key here)
│   ├── public/
│   │   └── firebase-messaging-sw.js             # Web FCM background push service worker
│   └── src/firebase/
│       ├── config.ts                            # Firebase Web SDK init + Emulator auto-connect
│       ├── messaging.ts                         # Web FCM permission, token registration & foreground listener
│       ├── presence.ts                          # RTDB online/offline presence & typing helpers
│       └── types.ts                             # TypeScript types matching the NEXORA schema
├── android/
│   └── app/
│       ├── google-services.json                 # Real Android Firebase config fetched from CLI
│       └── firebase-setup/
│           ├── build.gradle.kts.snippet         # Firebase BoM + SDK Gradle dependencies
│           ├── NexoraMessagingService.kt        # Android FCM service (token sync + notifications)
│           └── FirebaseEmulatorConfig.kt        # Android Emulator (10.0.2.2) connector for debug builds
├── functions/                                   # Cloud Functions v2 (TypeScript — local Emulator ready)
│   ├── package.json
│   ├── tsconfig.json
│   └── src/index.ts
├── tests/
│   └── security-rules.test.mjs                  # Automated rules unit tests (Firestore, RTDB, Storage)
└── docs/
    ├── DATABASE_SCHEMA.md                       # Complete NEXORA database & storage schema
    └── FIREBASE_SETUP.md                        # This setup and operations guide
```

---

## 4. Local Development with Firebase Emulator Suite

The Emulator Suite lets you run **Auth, Cloud Firestore, Realtime Database, Storage, and Cloud Functions** 100% locally with zero cloud quota usage and zero billing:

| Emulator | Host & Port | Android Emulator Address |
| :--- | :--- | :--- |
| **Emulator UI** | `http://127.0.0.1:4000` | — |
| **Authentication** | `127.0.0.1:9099` | `10.0.2.2:9099` |
| **Cloud Firestore** | `127.0.0.1:8080` | `10.0.2.2:8080` |
| **Realtime Database** | `127.0.0.1:9000` | `10.0.2.2:9000` |
| **Firebase Storage** | `127.0.0.1:9199` | `10.0.2.2:9199` |
| **Cloud Functions** | `127.0.0.1:5001` | `10.0.2.2:5001` |

### Common Commands

```powershell
# 1. Compile Cloud Functions TypeScript
npm run functions:build

# 2. Run automated security rules tests (Firestore + RTDB + Storage)
npm run test:rules

# 3. Start full local Firebase Emulator Suite (persists local state in ./emulator-data)
npm run emulators:start

# 4. Deploy ONLY verified free-tier rules & indexes (Firestore + RTDB)
npm run deploy:free
```

---

## 5. Security & Secrets Hygiene

- **Never expose service account private keys**: Any `*-firebase-adminsdk-*.json`, `*serviceAccount*.json`, `*.pem`, or `*.key` files are excluded in `.gitignore`. Client apps (React Web & Android) must **never** bundle Admin SDK credentials.
- **Test before deploying**: Always run `npm run test:rules` and confirm all Firestore, RTDB, and Storage security tests pass before running `npm run deploy:free`.
- **Client config vs. secrets**: Client Firebase keys in `web/.env.local`, `firebase-messaging-sw.js`, and `google-services.json` identify your Firebase project to client SDKs; actual data protection is strictly enforced by **Firebase Authentication + Security Rules**.
- **Recommended next hardening step**: Enable **Firebase App Check** (reCAPTCHA Enterprise/v3 for Web, Play Integrity for Android) before public launch.
