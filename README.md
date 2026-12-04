# NEXORA — Cross-Platform Real-Time Messaging Application

NEXORA is a minimal, premium real-time messaging platform built as a unified monorepo targeting **React Web** and **Native Android (Kotlin + Jetpack Compose)** backed by a single **Firebase** project (`nexora-messaging-app`).

---

## Monorepo Structure

```text
e:\REAL TIME CHAT APP\
├── web/                  # React + TypeScript + Vite web application
├── android/              # Native Kotlin + Jetpack Compose Android application
├── functions/            # Cloud Functions v2 (TypeScript, local Emulator Suite)
├── tests/                # Automated Firebase Security Rules test suite
├── docs/                 # Shared architecture, design system, schema & Firebase guides
├── firebase.json         # Firebase services & Emulator Suite configuration
├── .firebaserc           # Firebase project alias (nexora-messaging-app)
├── firestore.rules       # Deployed Cloud Firestore security rules
├── firestore.indexes.json# Deployed Cloud Firestore composite indexes
├── database.rules.json   # Deployed Realtime Database rules (presence & typing)
└── storage.rules         # Verified Storage security rules (local emulator)
```

---

## Current Milestone: Phase 1 — Project Foundation

Phase 1 delivers the complete project foundation, shared design system, light/dark themes, responsive navigation, and all UI screens for **Web** and **Android** without faking authentication or simulating live message delivery.

- **Web App (`web/`):** React 19 + TypeScript + Vite, three-column desktop messaging layout, responsive tablet/mobile navigation, Light & Dark theme engine, reusable UI primitives, and all 9 Phase 1 screens.
- **Android App (`android/`):** Native Kotlin + Jetpack Compose + Material 3, Compose Navigation, matching Light & Dark design tokens, reusable Composables, Firebase SDK + `google-services.json` integration, and all 7 Phase 1 screens.
- **Firebase Backend (Completed earlier):** Project `nexora-messaging-app` on the free Spark plan with Firestore (`asia-south1`), Realtime Database (`asia-southeast1`), tested rules (`10/10` passing), and full local Emulator Suite.

---

## Quick Start

### 1. Run the React Web App
```powershell
npm --prefix web install
npm run web:dev
```
Production typecheck & build:
```powershell
npm run web:typecheck
npm run web:build
```

### 2. Build the Native Android App
Ensure `JAVA_HOME` points to a valid JDK 17–21 installation (for example IntelliJ's bundled JBR 21) and `android/local.properties` points `sdk.dir` to your Android SDK:
```powershell
cd android
.\gradlew.bat assembleDebug
```

### 3. Run the Local Firebase Emulator Suite & Rules Tests
```powershell
npm run test:rules
npm run emulators:start
```

---

## Documentation

- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) — Monorepo architecture, screen map, and Phase 1 vs. Phase 2+ roadmap
- [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) — Unified color tokens (Light/Dark), typography, spacing, and component specs
- [docs/FIREBASE_SETUP.md](./docs/FIREBASE_SETUP.md) — Firebase backend configuration, Spark vs. Blaze guardrails, and manual Console steps
- [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md) — Canonical Cloud Firestore, Realtime Database, Storage, and FCM schemas
