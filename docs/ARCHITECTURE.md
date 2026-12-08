# NEXORA — System Architecture Documentation

This document describes the end-to-end architecture of **NEXORA**, a unified cross-platform messaging system serving **React Web** and **Native Android (Kotlin + Jetpack Compose)** from a single Firebase project (`nexora-messaging-app`).

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Clients["Cross-Platform Clients"]
        Web["React 19 + TS + Vite Web App\n(Vercel Production / Local Vite)"]
        Android["Native Kotlin + Jetpack Compose\n(com.nexora.messaging)"]
    end

    subgraph Security["Edge & Client Integrity"]
        VercelHeaders["Vercel Edge Headers & SPA Rewrites"]
        AppCheckWeb["Firebase App Check\n(reCAPTCHA v3)"]
        AppCheckAndroid["Firebase App Check\n(Play Integrity / Debug)"]
    end

    subgraph Firebase["Single Firebase Project: nexora-messaging-app"]
        Auth["Firebase Authentication\n(Unified UID, Email/Password)"]
        Firestore["Cloud Firestore (asia-south1)\nProfiles, Usernames, Chats, Messages,\nO(1) Cursors, Prefs, Blocked, Devices"]
        RTDB["Realtime Database (asia-southeast1)\nMulti-Device /presence + onDisconnect()\nMember-Gated /typing"]
        Storage["Firebase Storage (Emulator / Blaze)\nAvatars, Group Icons, Immutable Chat Media"]
        FCM["Firebase Cloud Messaging\nWeb Push SW + Android Notification Channel"]
        Functions["Cloud Functions v2 (Node 22 — Emulator / Blaze)\nonMessageCreated, onPresenceChanged,\nmanageGroupAction, deleteMessageSecure,\nreserveUsernameSecure"]
    end

    Web --> VercelHeaders
    Web --> AppCheckWeb
    Android --> AppCheckAndroid

    Web <--> Auth
    Android <--> Auth
    Web <--> Firestore
    Android <--> Firestore
    Web <--> RTDB
    Android <--> RTDB
    Web <--> Storage
    Android <--> Storage

    Firestore --> Functions
    RTDB --> Functions
    Functions --> FCM
    FCM --> Web
    FCM --> Android
```

---

## 2. Service Responsibility Split

| Concern | Service | Rationale |
| :--- | :--- | :--- |
| **User Identity** | Firebase Authentication | Single `uid` across Web and Android; passwords never touch Firestore |
| **Persistent Messaging & Profiles** | Cloud Firestore (`asia-south1`) | Strongly typed documents, atomic transactions, indexed real-time queries, cursor pagination |
| **Ephemeral Presence & Typing** | Realtime Database (`asia-southeast1`) | Sub-100ms WebSocket updates and server-side `onDisconnect()` connection cleanup |
| **Binary Media Storage** | Firebase Storage | Resumable uploads with `%` progress, MIME/size rules, CDN-ready download URLs (never Base64 in Firestore) |
| **Background Push Alerts** | Firebase Cloud Messaging | Multi-device fan-out to Web Service Worker and Android `FirebaseMessagingService` |
| **Trusted Server Operations** | Cloud Functions v2 | Server-side FCM dispatch, muted-chat filtering, stale token pruning, and Admin SDK sensitive operations |

---

## 3. Client Architectures

### 3.1 React Web Application (`web/`)
- **State & Context:**
  - `AuthContext` (`web/src/auth/AuthContext.tsx`): Tracks `onAuthStateChanged`, real-time Firestore `users/{uid}` snapshot, automatic multi-device RTDB presence (`startMultiDevicePresence(uid, 'web')`), automatic Web FCM token refresh, and single-device cleanup on logout.
  - `ThemeContext` (`web/src/design-system/ThemeContext.tsx`): Light / Dark / System theme persisted in `localStorage`, driven by CSS custom properties.
  - `useUserChats` (`web/src/hooks/useUserChats.ts`): Subscribes to live `chats`, peer `users/{uid}` profiles, live RTDB `presenceByUid`, private `chatPrefsById`, and `blockedUids`; sorts pinned chats to the top; excludes archived/muted chats from the global unread badge; triggers O(1) `markChatDelivered` automatically on incoming messages.
  - `useChatMessages` (`web/src/hooks/useChatMessages.ts`): Live snapshot listener for the latest 25 messages merged with cursor-paginated older pages (`startAfter`).
- **Routing (`web/src/navigation/useAppRoute.ts`):**
  - Hash-based routing (`#/login`, `#/register`, `#/messages`, `#/messages/:chatId`, `#/contacts`, `#/profile`, `#/settings`) ensuring zero-config compatibility with Vite dev, static hosting, and Service Worker notification deep-linking.
- **Responsive Layout (`web/src/layout/AppShell.tsx`):**
  - Desktop: 3-column layout (`LeftSidebar` + `ChatListPanel` + `ConversationPanel` + toggleable right inspector / `GroupInfoDrawer`).
  - Mobile: Bottom navigation bar hidden when a thread is open, back-arrow navigation to chat list, floating foreground push notification toast.

### 3.2 Native Android Application (`android/`)
- **Architecture Pattern:** Unidirectional data flow (`Repository -> Kotlin Flow -> ViewModel StateFlow -> Jetpack Compose UI`).
- **Application Lifecycle:**
  - `NexoraApplication.kt`: Configures local emulator routing in debug builds (`10.0.2.2`), installs `FirebaseAppCheck` (`DebugAppCheckProviderFactory` in debug, `PlayIntegrityAppCheckProviderFactory` in release), and creates the `nexora_messages` high-importance notification channel.
  - `MainActivity.kt` (`launchMode="singleTop"`): Extracts `chatId` from cold-start `intent` and warm-start `onNewIntent` (for `NEXORA_OPEN_CHAT` taps) and forwards `pendingChatId` into `NexoraApp`.
- **Repositories & ViewModels:**
  - `AuthRepository` / `AuthViewModel`: Real FirebaseAuth flows, atomic username transactions, resumable avatar uploads with `%` progress, and multi-device RTDB presence (`platform = "android"`).
  - `ChatRepository` / `PresenceRepository` / `MediaStorageRepository`: 1:1 schema parity with Web across Firestore, RTDB, and Storage (including emulator URL canonicalization between `10.0.2.2:9199` and `127.0.0.1:9199` in debug builds).
  - `PushNotificationManager` / `NexoraMessagingService`: Per-install `deviceId`, automatic token registration on login, single-device cleanup on logout, muted/active-chat suppression (`ActiveChatTracker`), and `PendingIntent` deep-linking.
- **Navigation Graph (`NexoraApp.kt`):**
  - Auth Graph: `login`, `register`
  - Protected App Graph: `chats`, `contacts`, `profile`, `settings`, `create_group`, `conversation/{chatId}`, `group_info/{chatId}`

---

## 4. Core Real-Time Data Flows

### 4.1 Multi-Device Presence Lifecycle
1. On sign-in, each client listens to RTDB `.info/connected`.
2. On connection, the client pushes a unique node at `/presence/{uid}/connections/{connId}` (`{ platform, connectedAt }`) and registers server-side `onDisconnect(connRef).remove()` plus `onDisconnect(lastSeenRef).set(ServerValue.TIMESTAMP)`.
3. Observers treat a user as **online** if and only if `Object.keys(connections).length > 0`.
4. Closing one device (e.g., Web tab) removes only that device's `connId`; if Android remains connected, the user stays online until the final device disconnects.

### 4.2 Efficient O(1) Delivery & Read Cursors
Instead of writing `deliveredBy`/`readBy` arrays to every historical message document (O(N) writes per chat open), NEXORA maintains two per-user timestamp maps directly on `chats/{chatId}`:
- `deliveredCursors.{uid}`: Updated once when a client receives a newer incoming message in `chats`.
- `readCursors.{uid}` + `unreadCounts.{uid} = 0`: Updated once when the user views the conversation.
- Message bubbles derive status in O(1) client memory by comparing `message.createdAt` against peers' `readCursors` and `deliveredCursors`.

### 4.3 Push Notification & Deep-Link Flow

```mermaid
sequenceDiagram
    participant Sender as Sender (Web or Android)
    participant FS as Cloud Firestore
    participant CF as Cloud Function (onMessageCreated)
    participant FCM as Firebase Cloud Messaging
    participant Recip as Recipient Device (Web SW / Android)

    Sender->>FS: Batch write message + chat preview
    FS-->>CF: onDocumentCreated(chats/{chatId}/messages/{messageId})
    CF->>FS: Validate membership, check blocked, chatPrefs.muted, settings, devices
    CF->>FCM: sendEachForMulticast(eligible tokens, chatId, clickAction)
    FCM-->>CF: Per-token success / error codes
    CF->>FS: Batch-delete invalid/expired device token docs
    FCM-->>Recip: Deliver push notification
    Recip->>Recip: Tap notification -> open /#/messages/{chatId} or conversation/{chatId}
```

---

## 5. Defense-in-Depth Security Model

NEXORA **never relies on client-side UI checks for authorization**:
1. **Identity & Token Validation:** Every Firestore, RTDB, Storage, and Callable Function call verifies `request.auth != null` and `request.auth.uid`.
2. **Strict Schema Enforcement:** `firestore.rules` uses explicit `.keys().hasOnly(...)` allow-lists, immutable `uid`/`email`/`createdAt`, `onlyOwnCursorUpdated()` anti-spoofing, strict `leaveGroup` admin-preservation logic, and zero client-side hard message deletes (`allow delete: if false`).
3. **Immutable Media & Membership Gating:** `storage.rules` cross-checks Firestore `chats/{chatId}` `members`/`adminIds`, enforces `resource == null` on media creation + `allow update: if false`, and limits media deletion to the original message sender or group admin.
4. **App Check:** Attests genuine Web (`ReCaptchaV3Provider`) and Android (`PlayIntegrityAppCheckProviderFactory` / `DebugAppCheckProviderFactory`) traffic.
5. **Trusted Cloud Functions:** Sensitive multi-step operations (`manageGroupAction`, `deleteMessageSecure`, `reserveUsernameSecure`) validate caller identity, Firestore roles, and target existence server-side via Admin SDK.
