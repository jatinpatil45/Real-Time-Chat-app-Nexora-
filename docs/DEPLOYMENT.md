# NEXORA — Production Deployment Instructions

This runbook covers deploying every component of **NEXORA**:
1. **React Web App** on **Vercel** (Live)
2. **Firebase Free-Tier (Spark) Rules & Indexes** (`firestore.rules`, `firestore.indexes.json`, `database.rules.json`)
3. **One-Time Firebase Console Activation** (Free Spark)
4. **Optional Blaze-Plan Services** (Cloud Storage & Cloud Functions v2 — requires explicit owner approval)
5. **Native Android Debug & Signed Release Builds**

---

## 1. Deploy React Web App to Vercel

### Live Production Deployment
- **Production URL:** https://nexora-messaging-tau.vercel.app
- **Vercel Project:** `patil-jatins-projects/nexora-messaging`
- **Connected Git Repo:** https://github.com/jatinpatil45/Real-Time-Chat-app-Nexora-

### Monorepo Vercel Configuration
- [`vercel.json`](../vercel.json):
  - `installCommand`: `npm --prefix web install`
  - `buildCommand`: `npm --prefix web run build` (`tsc --noEmit && vite build`)
  - `outputDirectory`: `web/dist`
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`)
  - Service Worker headers for `/firebase-messaging-sw.js` (`Service-Worker-Allowed: /`, `Cache-Control: no-cache, no-store, must-revalidate`)
  - SPA fallback rewrite to `/index.html`
- [`.vercelignore`](../.vercelignore): Excludes `android/`, `functions/`, `tests/`, `docs/`, `emulator-data/`, and local `web/.env.local`.

### Deploy via Vercel CLI
```powershell
# 1. Verify local TypeScript + Vite production build
npm run web:build

# 2. (First time on a new machine) Sign in and link project
vercel login
vercel link --yes --project nexora-messaging

# 3. Verify production env vars exist (ensure VITE_USE_FIREBASE_EMULATORS=false)
vercel env ls

# 4. Deploy to Vercel Production
vercel deploy --prod --yes
```

### Automatic GitHub Deployments
Because `patil-jatins-projects/nexora-messaging` is connected to `jatinpatil45/Real-Time-Chat-app-Nexora-`, pushing commits to `main` automatically triggers a fresh Vercel production build and alias update.

### Post-Deploy Smoke Checks
1. Open https://nexora-messaging-tau.vercel.app and confirm HTTP `200`, the **`Firebase Cloud`** badge renders in the top-right corner, and the browser console has **0 errors**.
2. Verify https://nexora-messaging-tau.vercel.app/firebase-messaging-sw.js returns HTTP `200` with `Service-Worker-Allowed: /`.
3. Confirm Login ↔ Register navigation and Dark/Light theme toggle work cleanly.

---

## 2. Deploy Firebase Free-Tier Rules & Indexes (Spark Plan)

**Mandatory Pre-Deploy Gate:** Always run the security rules suite against the local Firebase Emulator Suite before deploying any rules change:

```powershell
# 1. Run hardened Firestore, RTDB & Storage rules tests (must pass 8/8)
npm run test:rules

# 2. Deploy ONLY free-tier Firestore rules, Firestore indexes, and RTDB rules
npm run deploy:free
```

`npm run deploy:free` executes:
```powershell
firebase deploy --only firestore:rules,firestore:indexes,database
```

> [!CAUTION]
> Do **not** run bare `firebase deploy` while staying on the free Spark plan, as it attempts to deploy Cloud Functions and Cloud Storage (which require the Blaze plan).

---

## 3. One-Time Firebase Console Steps (Free Spark Plan)

Before signing in live on https://nexora-messaging-tau.vercel.app, complete these free Firebase Console settings once:

1. **Enable Authentication:** Firebase Console → **Authentication → Get Started → Sign-in method → Email/Password → Enable**.
2. **Authorize Vercel Domain:** Firebase Console → **Authentication → Settings → Authorized domains → Add domain** → `nexora-messaging-tau.vercel.app`.
3. **Enable Web Push (Optional, Free):** Generate a Web Push VAPID key pair under **Project Settings → Cloud Messaging → Web Push certificates**, add `VITE_FIREBASE_VAPID_KEY` in Vercel Production env vars, and redeploy.
4. **Enable App Check (Recommended, Free):** Register a reCAPTCHA v3 site key under **App Check → NEXORA Web**, add `VITE_FIREBASE_APP_CHECK_SITE_KEY` in Vercel Production env vars, and redeploy.

---

## 4. Optional Blaze-Plan Cloud Deployment (Requires Owner Approval)

Only execute these steps **if you explicitly approve upgrading `nexora-messaging-app` to the Blaze (pay-as-you-go) plan** for cloud media uploads and server-side push notification dispatch:

### A. Provision & Deploy Cloud Storage
1. Upgrade to Blaze in Firebase Console → **Usage and billing**.
2. Provision the default bucket in Firebase Console → **Storage → Get started**.
3. Deploy the verified rules:
   ```powershell
   npm run test:rules
   firebase deploy --only storage
   ```

### B. Deploy Cloud Functions v2
1. Compile and test locally first:
   ```powershell
   npm run functions:build
   npm run test:phase6
   ```
2. Set `ENFORCE_APP_CHECK=true` in Cloud Functions environment once App Check is active on both Web and Android, then deploy:
   ```powershell
   firebase deploy --only functions
   ```

---

## 5. Build & Release Native Android App (`android/`)

### A. Debug APK (Connected to Local Firebase Emulators)
```powershell
cd android
.\gradlew.bat assembleDebug
# Output: android/app/build/outputs/apk/debug/app-debug.apk
```

### B. Debug APK (Connected to Live Firebase Cloud)
```powershell
cd android
.\gradlew.bat assembleDebug -Pnexora.useEmulators=false
```

### C. Production Release APK / Android App Bundle (`.aab`)
1. Generate a release upload keystore **outside** the repository (never commit `.jks`/`.keystore` files):
   ```powershell
   keytool -genkey -v -keystore C:\secure\nexora-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias nexora
   ```
2. Extract your release **SHA-256** fingerprint (`keytool -list -v -keystore ...`) and register it in **Firebase Console → Project Settings → NEXORA Android** and **Firebase App Check → Play Integrity**, then refresh `android/app/google-services.json`.
3. Configure signing properties in Gradle or Play App Signing, then build the release bundle (automatically sets `BuildConfig.USE_FIREBASE_EMULATORS = false` and activates `PlayIntegrityAppCheckProviderFactory`):
   ```powershell
   cd android
   .\gradlew.bat bundleRelease
   # Output: android/app/build/outputs/bundle/release/app-release.aab
   ```

---

## 6. Pre-Release Checklist

- [ ] `npm run test:rules` passes (`8/8`)
- [ ] `npm run test:phase45` and `npm run test:phase6` pass (`0` failures)
- [ ] `npm run web:build` and `npm run functions:build` pass (`0` TypeScript errors)
- [ ] `.\gradlew.bat assembleDebug` succeeds (`BUILD SUCCESSFUL`)
- [ ] Secret scan confirms `0` leaked private keys, service accounts, or tracked `.env.local` files
- [ ] `VITE_USE_FIREBASE_EMULATORS=false` verified on Vercel Production
- [ ] `nexora-messaging-tau.vercel.app` added to Firebase Authentication Authorized Domains
