# NEXORA — Application Architecture

## 1. Monorepo Principles

NEXORA maintains a single source of truth for Firebase backend configuration, database contracts, security rules, and visual design tokens while allowing each client platform to use its idiomatic stack:

- **Web (`web/`):** React + TypeScript + Vite (modular CSS design tokens + React state/context + Firebase JS SDK v11+/v13)
- **Android (`android/`):** Native Kotlin + Jetpack Compose + Material 3 + Navigation Compose + Firebase Android BoM (`com.nexora.messaging`)
- **Backend (`firebase.json`, `*.rules`, `functions/`):** Single Firebase project `nexora-messaging-app` (Spark free tier for cloud Auth, Firestore, RTDB, FCM; local Emulator Suite for full-stack development)

---

## 2. Phase 1 Scope & Honest Boundaries

Phase 1 establishes the **application foundation, design system, theming, responsive navigation, and UI screens**:

| Capability | Phase 1 Status | Planned Phase 2+ Implementation |
| :--- | :--- | :--- |
| Project setup & build toolchains (Web + Android) | Complete & Verified | Ongoing |
| Unified Design System + Light/Dark Themes | Complete & Verified | Ongoing |
| Navigation (Desktop 3-col, Mobile responsive, Android Compose NavHost) | Complete & Verified | Deep-linking from FCM notifications |
| All UI Screens (Auth, Messages, Conversation, Contacts, Profile, Settings) | Complete & Verified | Connected to live Firebase streams |
| Firebase Auth (Login / Registration) | UI-only forms (explicit Phase 1 notice, no fake auth) | Real `FirebaseAuth` sign-in/sign-up + user doc creation |
| Real-time Messaging & Delivery | UI layout preview threads (composer displays Phase 1 notice, never pretends to send) | Live Firestore `chats/{chatId}/messages` + RTDB presence/typing |
| Media Uploads & Push Notifications | Rules & config ready | Integrated Storage/media pipeline & FCM token registration |

---

## 3. Navigation Topology

### Web Routes (Hash-based for zero-config static & Vite compatibility)
- `#/login` — Login Screen UI
- `#/register` — Registration Screen UI
- `#/messages` and `#/messages/:chatId` — Main 3-column workspace (Desktop) / Chat List -> Conversation push view (Mobile)
- `#/contacts` — Contacts directory screen
- `#/profile` — User profile screen
- `#/settings` — Appearance (Light/Dark/System), Privacy, Notifications, and Backend diagnostics

### Android Compose Navigation Graph
- `login` — Login Screen UI
- `register` — Registration Screen UI
- `chats` — Chat List Screen (with Bottom Navigation Bar)
- `conversation/{chatId}` — Dedicated full-screen Conversation Screen (Back navigation, Bottom Navigation Bar hidden)
- `contacts` — Contacts Screen (with Bottom Navigation Bar)
- `profile` — Profile Screen (with Bottom Navigation Bar)
- `settings` — Settings Screen with live Light/Dark/System theme switching (with Bottom Navigation Bar)

---

## 4. Existing Firebase Files Preserved

No Phase 0 Firebase files were deleted or overwritten:
- `web/src/firebase/{config.ts, messaging.ts, presence.ts, types.ts}`
- `web/public/firebase-messaging-sw.js`
- `web/.env.example`, `web/.env.local`
- `android/app/google-services.json`
- `android/app/firebase-setup/`
- Root `firebase.json`, `.firebaserc`, `firestore.rules`, `firestore.indexes.json`, `database.rules.json`, `storage.rules`, `functions/`, `tests/`
