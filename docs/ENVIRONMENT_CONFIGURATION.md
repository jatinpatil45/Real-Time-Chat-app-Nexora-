# NEXORA — Environment Configuration Guide

This document details all environment variables, platform configuration files, emulator toggles, and secret-hygiene rules across **React Web**, **Vercel Production**, **Native Android**, and **Cloud Functions v2**.

---

## 1. React Web Environment Variables (`web/.env.local`)

Copy [`web/.env.example`](../web/.env.example) to `web/.env.local` (gitignored and excluded from Vercel uploads via [`.vercelignore`](../.vercelignore)).

| Variable | Required | Local Emulator Value | Vercel Production Value | Description |
| :--- | :---: | :--- | :--- | :--- |
| `VITE_FIREBASE_API_KEY` | Yes | From `firebase apps:sdkconfig WEB ...` | Same (Encrypted on Vercel) | Public Firebase Web API key for `nexora-messaging-app` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Yes | `nexora-messaging-app.firebaseapp.com` | Same | Firebase Auth domain |
| `VITE_FIREBASE_DATABASE_URL` | Yes | `https://nexora-messaging-app-default-rtdb.asia-southeast1.firebasedatabase.app` | Same | Realtime Database regional URL |
| `VITE_FIREBASE_PROJECT_ID` | Yes | `nexora-messaging-app` | Same | Unified Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Yes | `nexora-messaging-app.firebasestorage.app` | Same | Firebase Storage bucket identifier |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Yes | `922224501052` | Same | FCM sender ID |
| `VITE_FIREBASE_APP_ID` | Yes | `1:922224501052:web:bd1a7e18a5871199b3fe39` | Same | Registered NEXORA Web app ID |
| `VITE_USE_FIREBASE_EMULATORS` | Yes | `true` | **`false`** | Routes Web SDK to local `127.0.0.1` emulators (`true`) or Firebase Cloud (`false`) |
| `VITE_FIREBASE_VAPID_KEY` | Optional | *(Blank or Console key)* | Console Web Push VAPID public key | Required to register live browser FCM push tokens |
| `VITE_FIREBASE_APP_CHECK_SITE_KEY` | Optional | *(Blank in emulator mode)* | Console reCAPTCHA v3 site key | Activates Web Firebase App Check (`ReCaptchaV3Provider`) |
| `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN` | Optional | `true` or debug token UUID | *(Omit in production)* | Enables local App Check debug attestation against cloud |

### Fetch Official Web Config via Firebase CLI
```powershell
firebase apps:sdkconfig WEB 1:922224501052:web:bd1a7e18a5871199b3fe39 --project nexora-messaging-app
```

### Managing Vercel Production Environment Variables
All 8 core variables (with `VITE_USE_FIREBASE_EMULATORS=false`) are configured on Vercel project `patil-jatins-projects/nexora-messaging`:

```powershell
# List configured Vercel environment variables
vercel env ls

# Add or update an optional variable (e.g., VAPID key or App Check site key)
vercel env add VITE_FIREBASE_VAPID_KEY production --value "<your-vapid-public-key>" --yes --force
vercel env add VITE_FIREBASE_APP_CHECK_SITE_KEY production --value "<your-recaptcha-v3-site-key>" --yes --force
```

> [!IMPORTANT]
> `web/.env.local` is explicitly listed in `.vercelignore` so local `VITE_USE_FIREBASE_EMULATORS=true` never overrides Vercel Production's `VITE_USE_FIREBASE_EMULATORS=false`.

---

## 2. Web Service Worker Configuration (`web/public/firebase-messaging-sw.js`)

Browsers execute service workers outside Vite's module bundler (`import.meta.env` is unavailable in static `public/` scripts). Therefore [`web/public/firebase-messaging-sw.js`](../web/public/firebase-messaging-sw.js) initializes Firebase using the **public** `nexora-messaging-app` Web client identifiers. Never place private keys or server tokens in this file.

---

## 3. Native Android Configuration (`android/`)

### 3.1 Firebase Client Config (`android/app/google-services.json`)
- Registered package name: `com.nexora.messaging`
- Registered Firebase App ID: `1:922224501052:android:94540f906f9ac1f7b3fe39`
- Re-download whenever you add SHA-1 / SHA-256 signing fingerprints in Firebase Console:
  ```powershell
  firebase apps:sdkconfig ANDROID 1:922224501052:android:94540f906f9ac1f7b3fe39 --project nexora-messaging-app --out android/app/google-services.json
  ```

### 3.2 Local SDK Path (`android/local.properties` — Gitignored)
```properties
sdk.dir=C\:\\Users\\<your-user>\\AppData\\Local\\Android\\Sdk
```

### 3.3 Emulator vs. Cloud Build Flag (`BuildConfig.USE_FIREBASE_EMULATORS`)
Configured in [`android/app/build.gradle.kts`](../android/app/build.gradle.kts):
- **Debug builds (`assembleDebug`):** Defaults to `USE_FIREBASE_EMULATORS = true`, routing Auth (`9099`), Firestore (`8080`), RTDB (`9000`), and Storage (`9199`) to the Android AVD host loopback `10.0.2.2`.
  - Override to point a debug build at Firebase Cloud:
    ```powershell
    .\gradlew.bat assembleDebug -Pnexora.useEmulators=false
    ```
- **Release builds (`assembleRelease`):** Hardcoded to `USE_FIREBASE_EMULATORS = false` and installs `PlayIntegrityAppCheckProviderFactory`.
- **Cleartext HTTP (`android/app/src/debug/AndroidManifest.xml`):** Enabled **only** for debug builds so Android AVDs can communicate with local `http://10.0.2.2:*` emulators; release builds enforce HTTPS-only traffic.

### 3.4 Windows Gradle / JDK Toolchain Note
If your Gradle JVM (`JAVA_HOME`) is a JRE without `jlink.exe` (such as IntelliJ's bundled JBR 21), [`android/app/build.gradle.kts`](../android/app/build.gradle.kts) automatically delegates `JavaCompile` to an installed full JDK 24 toolchain:
```powershell
$env:JAVA_HOME = "C:\Program Files\JetBrains\IntelliJ IDEA Community Edition 2025.1.3\jbr"
$env:ANDROID_HOME = "C:\Users\$env:USERNAME\AppData\Local\Android\Sdk"
cd android
.\gradlew.bat assembleDebug --no-daemon "-Porg.gradle.java.installations.paths=C:\Program Files\Java\jdk-24"
```

---

## 4. Cloud Functions v2 Configuration (`functions/`)

| Setting / Variable | Default (Local Emulator) | Recommended Cloud Value (Blaze) | Purpose |
| :--- | :--- | :--- | :--- |
| `engines.node` (`functions/package.json`) | `22` | `22` | Node.js 22 runtime |
| `ENFORCE_APP_CHECK` | `false` (unset) | `true` | Enforces Firebase App Check verification on `manageGroupAction`, `deleteMessageSecure`, and `reserveUsernameSecure` |
| Region (Firestore / HTTPS / Callables) | `asia-south1` | `asia-south1` | Co-located with Cloud Firestore `(default)` |
| Region (RTDB Trigger `onPresenceChanged`) | `asia-southeast1` | `asia-southeast1` | Co-located with RTDB `nexora-messaging-app-default-rtdb` |

---

## 5. Secrets & Credential Hygiene

Protected by [`.gitignore`](../.gitignore) and verified clean across workspace and git history:
- **Never commit:** `.env`, `.env.local`, `.env.*.local`, `*-firebase-adminsdk-*.json`, `*serviceAccount*.json`, `*.pem`, `*.key`, `*.p12`, `*.jks`, `*.keystore`, `android/local.properties`.
- **Client keys vs. secrets:** Firebase client identifiers in `web/.env.local`, `firebase-messaging-sw.js`, and `google-services.json` are public project identifiers by design; data access is strictly controlled by **Firebase Authentication**, **Security Rules**, and **App Check**.
