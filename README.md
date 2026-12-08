# NEXORA — Cross-Platform Real-Time Messaging Application

**NEXORA** is a production-ready, cross-platform real-time messaging platform built as a unified monorepo for **React Web** and **Native Android (Kotlin + Jetpack Compose)**, powered by a single **Firebase** backend (`nexora-messaging-app`, Free Spark Plan) and deployed live on **Vercel**.

- **Live Web App (Vercel Production):** https://nexora-messaging-tau.vercel.app
- **Firebase Project:** `nexora-messaging-app` (single project shared by Web & Android)
- **GitHub Repository:** https://github.com/jatinpatil45/Real-Time-Chat-app-Nexora-

---

## Key Features (Phases 1–6 Complete)

### Foundation & Cross-Platform Design System (Phase 1)
- Unified minimal premium UI with **Light**, **Dark**, and **System** themes across React Web and Native Android.
- Three-column desktop web workspace (`LeftSidebar` + `ChatListPanel` + `ConversationPanel` + collapsible `Inspector / GroupInfoDrawer`) and responsive mobile / Android Jetpack Compose navigation.

### Real Firebase Authentication & Profiles (Phase 2)
- Email/Password registration, sign-in, sign-out, password reset, email verification, and persistent auth sessions.
- Globally unique case-insensitive `@username` reservation via atomic Firestore transactions (`usernames/{usernameLower}`).
- Live cross-platform profile editing (display name, unique username swap, bio) and profile photo uploads to Firebase Storage with progress indicators.

### Real-Time Private Messaging (Phase 3)
- Prefix `@username` user search and deterministic duplicate-free 1:1 chats (`dm_<uidA>_<uidB>`).
- Real-time Cloud Firestore snapshot listeners, server timestamps, cursor-based history pagination (`limit(25)` + `startAfter`), message replies, and sender-authorized message editing and soft deletion (Base64 file payloads explicitly rejected).

### Cross-Platform Synchronization (Phase 4)
- **Multi-Device Presence & Last Seen:** Firebase Realtime Database (`/presence/{uid}/connections/{connId}`) with server-side `onDisconnect()` cleanup. Users stay online as long as at least one Web or Android device is connected.
- **Typing Indicators:** Real-time member-gated RTDB `/typing/{chatId}/{uid}` with debounce and `onDisconnect().remove()`.
- **Efficient O(1) Delivery & Read Receipts:** Per-user `deliveredCursors` and `readCursors` maps on `chats/{chatId}` (never mutating historical messages) powering Sent (`✓`), Delivered (`✓✓`), and Read (`✓✓` blue) ticks plus unread counters.
- **Per-User Chat Preferences & User Blocking:** Private synced Pin (sorted to top), Archive (`Archived` tab), and Mute (`users/{uid}/chatPrefs/{chatId}`), plus user blocking (`users/{uid}/blocked/{blockedUid}`) enforced directly in `firestore.rules`.

### Group Conversations & Media Sharing (Phase 5)
- **Groups:** Create groups (`grp_*`), set/edit group name, description, and group image, manage admin roles (`adminIds`), add/remove members, view live member online status, and leave groups with automatic admin handoff.
- **Media Attachments:** Send images (10 MB), videos (50 MB), audio (15 MB), and documents (25 MB) via Firebase Storage with live `%` upload progress, inline previews, download links, and strict MIME/size validation. Only metadata and download URLs are stored in Firestore.
- *(Voice and video calling are intentionally outside Phases 1–6.)*

### Push Notifications & Production Security (Phase 6)
- **Multi-Device FCM (Web & Android):** Per-installation `deviceId` tokens under `users/{uid}/devices/{deviceId}`, Android 13+ runtime `POST_NOTIFICATIONS` permission, Web Service Worker (`/firebase-messaging-sw.js`) + foreground in-app toasts, muted-chat & blocked-user filtering, automatic invalid/expired token pruning, and notification tap deep-linking straight into the exact conversation (`/#/messages/{chatId}` on Web, `NEXORA_OPEN_CHAT` intent on Android).
- **Hardened Rules, App Check & Trusted Cloud Functions:** Field allow-lists, email immutability, own-UID cursor integrity, immutable Storage chat objects (`resource == null`), sender/admin-only attachment deletion, Firebase App Check (`ReCaptchaV3Provider` on Web, `PlayIntegrity` / `Debug` on Android), and trusted Cloud Functions v2 (`onMessageCreated`, `manageGroupAction`, `deleteMessageSecure`, `reserveUsernameSecure`).

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Web Client** | React 19, TypeScript 5.7, Vite 6, Lucide Icons, Firebase JS SDK v11 |
| **Android Client** | Kotlin 2.1, Jetpack Compose, Material 3, Navigation Compose, Coil 2.7, Firebase Android BoM 33.12 |
| **Backend Services** | Firebase Auth, Cloud Firestore (`asia-south1`), Realtime Database (`asia-southeast1`), Firebase Storage (Emulator), FCM, App Check |
| **Serverless Triggers** | Cloud Functions v2 (Node.js 22, TypeScript, modular `firebase-admin` v13 — local Emulator Suite) |
| **Web Hosting** | Vercel (`patil-jatins-projects/nexora-messaging`) |
| **Testing** | Node Test Runner (`node --test`), `@firebase/rules-unit-testing`, Firebase Emulator Suite |

---

## Monorepo Structure

```text
e:\REAL TIME CHAT APP\
├── web/                           # React + TypeScript + Vite web application
│   ├── public/
│   │   └── firebase-messaging-sw.js   # Web FCM background push & notification-click deep-linking
│   ├── src/
│   │   ├── auth/                  # AuthContext (session, multi-device presence, Web FCM lifecycle)
│   │   ├── components/            # LeftSidebar, ChatListPanel, ConversationPanel, Group modals/drawer
│   │   ├── design-system/         # Shared theme tokens (Light/Dark) & reusable UI primitives
│   │   ├── firebase/              # config (+App Check), authService, chatService, mediaService, messaging, presence, types
│   │   ├── hooks/                 # useUserChats, useChatMessages
│   │   ├── layout/                # Responsive 3-column AppShell + foreground push toast
│   │   ├── navigation/            # Hash router (#/messages/:chatId)
│   │   └── screens/               # Login, Register, Contacts, Profile, Settings (Devices, Blocked, Security)
│   ├── .env.example               # Web environment template
│   └── package.json
├── android/                       # Native Kotlin + Jetpack Compose Android application
│   ├── app/
│   │   ├── google-services.json   # Real Android Firebase config (nexora-messaging-app)
│   │   ├── build.gradle.kts       # Compose, Coil, Firebase Auth/Firestore/RTDB/FCM/Storage/AppCheck
│   │   └── src/main/java/com/nexora/messaging/
│   │       ├── auth/              # AuthRepository, AuthViewModel, UserProfile
│   │       ├── chat/              # ChatRepository, PresenceRepository, MediaStorageRepository, ViewModels
│   │       ├── firebase/          # FirebaseEmulatorConfig, PushNotificationManager, NexoraMessagingService
│   │       ├── ui/                # Theme, Components, NexoraApp NavHost, all Compose screens
│   │       ├── MainActivity.kt    # singleTop deep-link entry for notification taps
│   │       └── NexoraApplication.kt   # Emulator init, App Check provider, notification channel
│   └── gradle/libs.versions.toml
├── functions/                     # Cloud Functions v2 (TypeScript — local Emulator ready)
│   ├── src/index.ts               # onMessageCreated, onPresenceChanged, onUserDeleted, trusted callables
│   └── package.json
├── tests/                         # Automated Firebase Emulator test suites
│   ├── security-rules.test.mjs    # Firestore, RTDB, Storage security rules (8 suites)
│   ├── auth-flows.test.mjs        # Auth & unique username E2E tests
│   ├── messaging-flows.test.mjs   # 1:1 messaging & pagination E2E tests
│   ├── sync-groups-media.test.mjs # Phase 4 & 5 multi-device presence, groups & media E2E
│   └── notifications-security.test.mjs # Phase 6 FCM filtering, token pruning & Cloud Functions callables
├── docs/                          # Complete project documentation
├── firebase.json                  # Firebase services & Emulator Suite ports
├── .firebaserc                    # Project alias -> nexora-messaging-app
├── firestore.rules                # Hardened Cloud Firestore rules (deployed on Spark)
├── firestore.indexes.json         # Composite Firestore indexes (deployed on Spark)
├── database.rules.json            # Hardened RTDB rules (deployed on Spark)
├── storage.rules                  # Hardened Storage rules (verified in Emulator)
├── vercel.json                    # Vercel monorepo build, SPA rewrites & security headers
├── .vercelignore                  # Excludes Android, Functions, tests & local .env.local from Vercel
└── package.json                   # Root workspace scripts
```

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js 22+** and **npm 10+**
- **Firebase CLI** (`npm install -g firebase-tools`, logged in via `firebase login`)
- **Java 21/24 + Android SDK** (for building/running the native Android app)

### 1. Install Dependencies
```powershell
npm install
npm --prefix web install
npm --prefix functions install
```

### 2. Configure Web Environment
Copy `web/.env.example` to `web/.env.local` and set your `nexora-messaging-app` values (set `VITE_USE_FIREBASE_EMULATORS=true` for local Emulator Suite development, or `false` for Firebase Cloud). See [docs/ENVIRONMENT_CONFIGURATION.md](./docs/ENVIRONMENT_CONFIGURATION.md).

### 3. Start Firebase Emulator Suite & Web App
```powershell
# Terminal 1 — Start local Auth, Firestore, RTDB, Storage & Functions emulators
npm run emulators:start:fresh

# Terminal 2 — Start React + Vite dev server (http://127.0.0.1:5173)
npm run web:dev
```

### 4. Build Native Android Debug APK
```powershell
cd android
.\gradlew.bat assembleDebug
```
Debug builds automatically connect to host emulators at `10.0.2.2` (`USE_FIREBASE_EMULATORS=true` by default; pass `-Pnexora.useEmulators=false` to point a debug build at Firebase Cloud).

---

## Automated Verification Commands

```powershell
# Compile TypeScript checks & production bundles
npm run web:build
npm run functions:build

# Run Firebase Emulator test suites (run sequentially to allow port release)
npm run test:rules       # Firestore, RTDB & Storage hardened security rules (8/8)
npm run test:auth        # Authentication & unique username flows
npm run test:messaging   # Private messaging, replies, edits & pagination
npm run test:phase45     # Multi-device presence, typing, cursors, blocking, groups & media
npm run test:phase6      # Multi-device FCM filtering, token pruning & trusted Cloud Functions

# Deploy ONLY verified free-tier Firebase rules & indexes (Spark plan)
npm run deploy:free
```

---

## Documentation Index

- [**Architecture Documentation**](./docs/ARCHITECTURE.md) — System design, data flows, cross-platform sync, groups/media, notifications, and defense-in-depth security model
- [**Firebase Setup Guide**](./docs/FIREBASE_SETUP.md) — Single-project setup (`nexora-messaging-app`), Spark vs. Blaze boundaries, Auth/FCM/App Check Console steps, and Emulator Suite guide
- [**Database & Storage Schema**](./docs/DATABASE_SCHEMA.md) — Canonical Cloud Firestore, Realtime Database, Firebase Storage, and FCM payload contracts
- [**Environment Configuration**](./docs/ENVIRONMENT_CONFIGURATION.md) — Complete reference for Web, Vercel, Android, and Cloud Functions environment variables and secret hygiene
- [**Deployment Instructions**](./docs/DEPLOYMENT.md) — Step-by-step production deployment for Vercel Web, Firebase Free Tier, optional Blaze Cloud Functions/Storage, and Android Release builds
- [**Design System**](./docs/DESIGN_SYSTEM.md) — Unified Light/Dark color tokens, typography, spacing, and UI component specs
- [**Phase 6 Security Report**](./docs/SECURITY_REPORT.md) — Hardening audit, adversarial test results, App Check summary, and secret-scan findings
