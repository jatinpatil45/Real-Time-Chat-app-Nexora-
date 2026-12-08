# NEXORA — Phase 6 Notifications & Security Audit Report

**Project:** `nexora-messaging-app` (Free Spark Plan — No paid Blaze services enabled or deployed)
**Platforms Covered:** React + TypeScript Web, Native Kotlin + Jetpack Compose Android, Cloud Firestore, Firebase Realtime Database, Firebase Storage (local Emulator), Firebase Cloud Messaging (FCM), Cloud Functions v2 (local Emulator)

---

## 1. Notifications Architecture & Verification

| Requirement | Implementation | Verification |
| :--- | :--- | :--- |
| **Android FCM** | `NexoraMessagingService.kt` + `PushNotificationManager.kt` + high-importance `nexora_messages` channel + Android 13+ (`POST_NOTIFICATIONS`) runtime request | Verified in `gradlew assembleDebug` (v0.6.0) |
| **Web FCM** | `web/src/firebase/messaging.ts` + `web/public/firebase-messaging-sw.js` (VAPID-key registration + foreground `onMessage` toast + background `onBackgroundMessage`) | Verified in `npm run web:build` (`tsc --noEmit && vite build`) |
| **Multi-Device Token Registration** | Unique per-install `deviceId` stored in `localStorage` (Web) and `SharedPreferences` (Android), persisted at `users/{uid}/devices/{deviceId}` with `platform`, `deviceName`, `appVersion`, `notificationsEnabled`; sign-out removes only the active device | Verified in `tests/notifications-security.test.mjs` & `tests/security-rules.test.mjs` |
| **New Message Dispatch & Muted Filtering** | Trusted Cloud Function `onMessageCreated` (`asia-south1`) validates sender membership, skips `deleted`/`system` messages, excludes blocked senders (`users/{uid}/blocked/{sender}`), **muted conversations** (`users/{uid}/chatPrefs/{chatId}.muted == true`), disabled global settings (`users/{uid}.settings.notificationsEnabled == false`), and disabled devices | Verified in `tests/notifications-security.test.mjs` (Test 1) |
| **Tap Deep-Linking** | Android: `PendingIntent` (`NEXORA_OPEN_CHAT` + `chatId` extra) -> `MainActivity` (`launchMode="singleTop"`, cold + `onNewIntent`) -> `NexoraApp` opens `conversation/{chatId}`. Web: Service Worker `notificationclick` posts `NEXORA_OPEN_CHAT` to existing tab or opens `/#/messages/{chatId}`; foreground toast navigates directly | Verified across `MainActivity.kt`, `NexoraApp.kt`, `firebase-messaging-sw.js`, `AppShell.tsx` |
| **Invalid/Expired Token Cleanup** | `pruneInvalidDeviceTokens()` inspects per-token FCM multicast results (`messaging/registration-token-not-registered`, `messaging/invalid-registration-token`, `messaging/mismatched-credential`) and batch-deletes stale docs from `users/{uid}/devices` | Verified in `tests/notifications-security.test.mjs` (Test 1) |

---

## 2. Security Audit Findings & Remediations

### 2.1 Cloud Firestore Rules (`firestore.rules` — Deployed Live on Spark)
- **Unauthorized Profile Modification Hardened:**
  - Enforced strict field allow-list (`hasOnly`) on `users/{userId}`, blocking arbitrary/privileged fields (`role`, `isAdmin`, `password`, `passwordHash`, `secret`, `privateKey`).
  - Enforced `email` matches `request.auth.token.email` on `create` and is immutable on `update`.
  - Restricted `photoUrl` to `null` or `^https?://.+` (blocks `javascript:` and Base64 URIs).
  - Enforced strict owner isolation and field allow-lists on `users/{uid}/devices`, `users/{uid}/blocked`, and `users/{uid}/chatPrefs`.
- **Cursor Spoofing Blocked:**
  - Added `onlyOwnCursorUpdated('deliveredCursors')` and `onlyOwnCursorUpdated('readCursors')` so a user can only update their own UID cursor entry (cannot forge another user's delivery/read receipt).
- **Group Member & Admin Boundaries Hardened:**
  - Regular members cannot modify `name`, `description`, `photoUrl`, `members`, or `adminIds`.
  - Self-removing admins are routed strictly through the `leaveGroup` branch (`request.auth.uid in request.resource.data.members` required for general admin updates).
  - Non-admins leaving a group must keep `adminIds` strictly unchanged; co-admins leaving while other admins remain may remove only themselves; only the final admin leaving may nominate 1 remaining member.
- **Message Integrity & Unauthorized Deletion Blocked:**
  - `allow delete: if false` on `chats/{chatId}/messages/{messageId}` (hard deletion completely blocked on clients).
  - Soft-delete (`deleted: true`) and text edits strictly require `resource.data.senderId == request.auth.uid`, `resource.data.deleted == false`, and `resource.data.type != 'system'`.
  - Clients cannot forge `'system'` messages (reserved for trusted Admin SDK Cloud Functions).
  - Media messages must reference `storagePath` strictly scoped to `chats/{chatId}/{folder}/{messageId}/...` and `^https?://.+` URLs (zero Base64).

### 2.2 Realtime Database Rules (`database.rules.json` — Deployed Live on Spark)
- Removed legacy `/status/{uid}` write path; default `.read: false`, `.write: false`.
- Enforced strict `auth.uid === $uid` write ownership on `/presence/{uid}/connections/{connId}` and `/presence/{uid}/lastSeen`, valid `platform` (`web` | `android`), and timestamp upper bound (`<= now + 60000`) to prevent future-timestamp spoofing.
- Enforced strict chat-member-only reads and own-UID writes on `/typing/{chatId}/{uid}` gated by `/chatMembers/{chatId}`.

### 2.3 Firebase Storage Rules (`storage.rules` — Verified in Emulator)
- Enforced `resource == null` on all chat media `allow create` rules plus `allow update: if false`, making uploaded chat images, videos, audio, and documents **immutable** once written (prevents another participant from overwriting existing attachments).
- Tightened chat media `allow delete` from any participant to **original message sender OR group admin only** (`isMessageSender(chatId, messageId) || isChatAdmin(chatId)`).
- Enforced zero-byte prevention (`size > 0`), MIME whitelists, and size caps (Avatars/Group Icons 5 MB, Images 10 MB, Audio 15 MB, Documents 25 MB, Videos 50 MB).

### 2.4 Firebase App Check
- **Web (`web/src/firebase/config.ts`):** Integrated `firebase/app-check` with `ReCaptchaV3Provider` + `isTokenAutoRefreshEnabled: true` when `VITE_FIREBASE_APP_CHECK_SITE_KEY` is provided (optional debug token via `VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN`; cleanly bypassed in local emulator mode without fabricating keys).
- **Android (`NexoraApplication.kt`, `android/app/build.gradle.kts`):** Integrated `firebase-appcheck-playintegrity` (release builds) and `firebase-appcheck-debug` (debug builds) via Firebase BoM `33.12.0`.
- **Cloud Functions (`functions/src/index.ts`):** All callable functions support `enforceAppCheck: process.env.ENFORCE_APP_CHECK === 'true'` so production cloud deployments enforce App Check tokens on every sensitive call.

### 2.5 Trusted Cloud Functions (`functions/src/index.ts` — Verified in Emulator, Not Deployed on Spark)
- `onMessageCreated`: Trusted FCM multicast dispatcher with muted-chat/block/settings filtering and stale token pruning.
- `onPresenceChanged`: Mirrors multi-device RTDB `/presence/{uid}` state into Firestore `users/{uid}`.
- `onUserDeleted`: Cleans up RTDB `/presence/{uid}`, owned `usernames/{usernameLower}`, and private subcollections.
- `manageGroupAction` (`onCall`): Server-side group admin verification, target UID existence check, >= 1 admin invariant, atomic Firestore + RTDB `chatMembers` sync, and trusted `'system'` audit message creation.
- `deleteMessageSecure` (`onCall`): Verifies sender or group admin authorization, soft-deletes message, refreshes chat preview, and cleans up linked Storage binary via Admin SDK.
- `reserveUsernameSecure` (`onCall`): Server-side regex validation and atomic username swap transaction.

### 2.6 Secret & Credential Leak Audit
- **Workspace & Git History Scan:** **0 critical/high findings**.
  - No private keys (`.pem`, `.key`, `PRIVATE KEY`), no GCP/Firebase service account JSON files (`"type": "service_account"`, `"private_key"`), no AWS/GitHub/OpenAI/Stripe secrets, and no hardcoded Bearer tokens found anywhere in workspace files or git history.
  - `web/.env.local` is properly gitignored and NOT tracked in git (`git ls-files` verified 0 sensitive tracked files).
  - Public Firebase client identifiers (`apiKey`, `appId`, `projectId`) appear only in `android/app/google-services.json`, `web/public/firebase-messaging-sw.js`, and gitignored `web/.env.local` — these are public client identifiers by Firebase design and are protected by Security Rules + App Check.

---

## 3. Manual Production Setup Items (Require Owner Action When Moving Off Spark / Local Emulators)
1. **Web Push VAPID Key:** Generate a Web Push key pair in Firebase Console → Project Settings → Cloud Messaging → Web Push certificates, and set `VITE_FIREBASE_VAPID_KEY` in `web/.env.local`.
2. **Web App Check Site Key:** Register reCAPTCHA v3 in Firebase Console → App Check for `NEXORA Web`, set `VITE_FIREBASE_APP_CHECK_SITE_KEY` in `web/.env.local`, and enable App Check enforcement for Firestore / RTDB / Storage.
3. **Android Play Integrity:** Register Android SHA-256 signing fingerprints in Firebase Console → App Check (Play Integrity) for release APKs.
4. **Blaze Plan (Optional / Requires Approval):** Deploying Cloud Functions (`functions/src/index.ts`) and Cloud Storage (`storage.rules`) to Firebase Cloud requires upgrading `nexora-messaging-app` to Blaze; per your instructions, **no paid services were enabled or deployed**.
