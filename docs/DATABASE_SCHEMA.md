# NEXORA — Firebase Database & Storage Schema

This document defines the canonical backend data architecture for the **NEXORA** messaging application across **Cloud Firestore**, **Firebase Realtime Database (RTDB)**, **Firebase Storage**, and **Firebase Cloud Messaging (FCM)** — all unified inside a single Firebase project (`nexora-messaging-app`).

---

## 1. Service Responsibility Split

| Service | Plan Status | Purpose in NEXORA |
| :--- | :--- | :--- |
| **Firebase Authentication** | Free (Spark) | Unified user identity (`uid`) across React Web and Native Android (Email/Password, Google Sign-In) |
| **Cloud Firestore** (`asia-south1`) | Free (Spark) | Persistent structured data: user profiles, unique usernames, chats/groups, messages, reactions, read receipts, device FCM tokens, block lists |
| **Firebase Realtime Database** (`asia-southeast1`) | Free (Spark) | Ultra-low-latency ephemeral state using `onDisconnect()`: live online/offline presence (multi-device) and real-time typing indicators |
| **Firebase Cloud Messaging (FCM)** | Free (Spark) | Push notifications for Web (service worker + VAPID key) and Native Android (`FirebaseMessagingService`) |
| **Firebase Storage** | Local Emulator (Free) / Cloud requires Blaze | Media binary storage (avatars, images, videos, voice notes/audio, documents). Security rules & Emulator Suite are configured; cloud provisioning is intentionally paused to remain on the free Spark plan |
| **Cloud Functions (v2)** | Local Emulator (Free) / Cloud requires Blaze | Event-driven server triggers (push notifications on new message, presence mirror to Firestore, unread counter hygiene). Built and tested locally in Emulator Suite; not deployed to cloud on Spark |

---

## 2. Cloud Firestore Schema

### 2.1 `users/{userId}`
Stores profile information for each authenticated user. Document ID **must equal** `request.auth.uid`. Passwords are **never** stored in Firestore (explicitly rejected by `firestore.rules`).

```json
{
  "uid": "string (immutable, matches auth.uid)",
  "username": "string (3..30 chars, [A-Za-z0-9_.])",
  "usernameLower": "string (lowercase username, matches usernames/{usernameLower})",
  "displayName": "string (1..80 chars)",
  "email": "string",
  "photoUrl": "string | null",
  "bio": "string (0..250 chars)",
  "isOnline": "boolean (optional)",
  "settings": {
    "readReceipts": "boolean",
    "lastSeenVisibility": "'everyone' | 'contacts' | 'nobody'",
    "notificationsEnabled": "boolean"
  },
  "createdAt": "Timestamp (immutable)",
  "updatedAt": "Timestamp",
  "lastSeen": "Timestamp"
}
```

### 2.2 `users/{userId}/devices/{deviceId}` *(Private Subcollection)*
Stores per-device FCM tokens for React Web browsers and Native Android installations. **Only readable and writable by `userId`.**

```json
{
  "token": "string (FCM registration token)",
  "platform": "'web' | 'android'",
  "deviceName": "string (optional)",
  "appVersion": "string (optional)",
  "notificationsEnabled": "boolean",
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```

### 2.3 `users/{userId}/blocked/{blockedUserId}` *(Private Subcollection)*
Tracks users blocked by `userId`. **Only readable and writable by `userId`.** Enforced by `firestore.rules` so neither side can create new messages in a blocked 1:1 private conversation.

```json
{
  "blockedUid": "string (must equal document ID)",
  "createdAt": "Timestamp"
}
```

### 2.3b `users/{userId}/chatPrefs/{chatId}` *(Private Subcollection)*
Stores per-user conversation preferences synchronized across Web and Android without mutating shared chat documents. **Only readable and writable by `userId`.**

```json
{
  "chatId": "string (must equal document ID)",
  "pinned": "boolean",
  "archived": "boolean",
  "muted": "boolean",
  "updatedAt": "Timestamp"
}
```

### 2.4 `usernames/{username}`
Guarantees globally unique handles (`lowercase [a-z0-9_.]{3,30}`) using atomic Firestore transactions.

```json
{
  "uid": "string (owner auth.uid)",
  "createdAt": "Timestamp"
}
```

### 2.5 `chats/{chatId}`
Represents **1:1 private conversations** (`dm_<sortedUidA>_<sortedUidB>`) and **group chats** (`grp_<autoId>`). Uses efficient O(1) per-user `deliveredCursors` and `readCursors` maps instead of updating every historical message document.

```json
{
  "chatId": "dm_uidA_uidB | grp_abc123",
  "type": "'private' | 'group'",
  "members": ["uidA", "uidB"],
  "adminIds": ["uidA"],
  "name": "string | null (required for groups)",
  "description": "string (optional for groups, <= 500 chars)",
  "photoUrl": "string | null (group avatar URL in Firebase Storage)",
  "lastMessage": "string (latest preview snippet)",
  "lastMessageType": "'text' | 'image' | 'video' | 'audio' | 'document' | 'system' | null",
  "lastMessageSenderId": "string | null",
  "lastMessageAt": "Timestamp | null",
  "unreadCounts": {
    "uidA": 0,
    "uidB": 3
  },
  "deliveredCursors": {
    "uidA": "Timestamp",
    "uidB": "Timestamp"
  },
  "readCursors": {
    "uidA": "Timestamp",
    "uidB": "Timestamp"
  },
  "createdBy": "string (immutable)",
  "createdAt": "Timestamp (immutable)",
  "updatedAt": "Timestamp"
}
```

### 2.6 `chats/{chatId}/messages/{messageId}`
Stores ordered chat messages inside a conversation. Paginated via `orderBy('createdAt', 'desc').limit(25)` + `startAfter(cursor)`. Files are uploaded to Firebase Storage and **never** stored as Base64 in Firestore (blocked by `firestore.rules`); Firestore stores only `media` metadata and download URLs.

```json
{
  "messageId": "string (matches document ID)",
  "senderId": "string (must equal auth.uid on create, immutable)",
  "text": "string (0..4000 chars; required non-empty for text messages, optional caption for media)",
  "type": "'text' | 'image' | 'video' | 'audio' | 'document' | 'system'",
  "media": {
    "url": "string (Firebase Storage download URL)",
    "storagePath": "string (chats/{chatId}/{folder}/{messageId}/{fileName})",
    "fileName": "string",
    "mimeType": "string",
    "sizeBytes": "number"
  },
  "createdAt": "Timestamp (serverTimestamp, immutable)",
  "editedAt": "Timestamp | null",
  "replyTo": {
    "messageId": "string",
    "senderId": "string",
    "senderName": "string",
    "text": "string (quoted snippet)"
  },
  "deleted": "boolean (soft-delete authorized for original sender only)"
}
```

### 2.7 Composite Indexes (`firestore.indexes.json`)
1. `chats`: `members` (`ARRAY_CONTAINS`) + `updatedAt` (`DESCENDING`) — Inbox chat list ordered by recent activity.
2. `chats`: `members` (`ARRAY_CONTAINS`) + `type` (`ASCENDING`) + `updatedAt` (`DESCENDING`) — Filter private vs. group chats.
3. `messages` (collection): `type` (`ASCENDING`) + `createdAt` (`DESCENDING`) — Shared media / document gallery inside a chat.

---

## 3. Firebase Realtime Database Schema (Multi-Device Presence & Typing)

Realtime Database handles volatile, high-frequency signals with server-side `onDisconnect()` cleanup. A user is considered **online** if and only if `/presence/{userId}/connections` contains at least one active device connection.

```json
{
  "presence": {
    "{userId}": {
      "lastSeen": 1733290000000,
      "connections": {
        "{connectionId}": {
          "platform": "web | android",
          "connectedAt": 1733290000000
        }
      }
    }
  },
  "chatMembers": {
    "{chatId}": {
      "{userId}": true
    }
  },
  "typing": {
    "{chatId}": {
      "{userId}": {
        "isTyping": true,
        "displayName": "Alice",
        "updatedAt": 1733290005000
      }
    }
  }
}
```

### Multi-Device Presence Lifecycle (`web/src/firebase/presence.ts` & `PresenceRepository.kt`)
1. Client listens to `.info/connected`.
2. On connect, client pushes a unique connection entry at `/presence/{uid}/connections/{connId}` (`{ platform, connectedAt }`), attaches `onDisconnect(connRef).remove()`, and registers `onDisconnect(lastSeenRef).set(ServerValue.TIMESTAMP)`.
3. Disconnecting one device (e.g., Web) removes only that device's `connId`; if Android is still connected, `/presence/{uid}/connections` still has 1 entry so the user remains online. Once the final connection drops, the user transitions offline with the accurate server `lastSeen`.
4. For typing indicators, client writes `/typing/{chatId}/{uid}` with `onDisconnect().remove()` so typing indicators disappear automatically even if a browser tab crashes or mobile network drops.

---

## 4. Firebase Storage Path Schema

> [!NOTE]
> Storage security rules (`storage.rules`) are fully enforced and tested in the local Firebase Emulator Suite. Cloud Storage provisioning is skipped on the free Spark plan because new Firebase projects require the Blaze plan for Cloud Storage buckets.

| Path Pattern | Allowed MIME Types | Max Size | Read Access | Write Access |
| :--- | :--- | :---: | :--- | :--- |
| `avatars/{userId}/{fileName}` | `image/jpeg`, `image/png`, `image/webp` | 5 MB | Any signed-in user | Owner (`auth.uid == userId`) |
| `groups/{chatId}/avatar/{fileName}` | `image/jpeg`, `image/png`, `image/webp` | 5 MB | Chat participants | Group admins |
| `chats/{chatId}/images/{messageId}/{fileName}` | `image/jpeg`, `image/png`, `image/webp`, `image/gif` | 10 MB | Chat participants | Chat participants |
| `chats/{chatId}/videos/{messageId}/{fileName}` | `video/mp4`, `video/webm`, `video/quicktime` | 50 MB | Chat participants | Chat participants |
| `chats/{chatId}/audio/{messageId}/{fileName}` | `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/webm`, `audio/wav`, `audio/aac` | 15 MB | Chat participants | Chat participants |
| `chats/{chatId}/documents/{messageId}/{fileName}` | PDF, TXT, DOC/DOCX, XLS/XLSX, PPT/PPTX, ZIP | 25 MB | Chat participants | Chat participants |

---

## 5. FCM Push Notification Payload Contract

Sent to each recipient's `users/{recipientUid}/devices/{deviceId}.token` (handled locally via the Cloud Functions emulator or an external push worker):

```json
{
  "notification": {
    "title": "Sender Display Name (or Group Name)",
    "body": "Message preview or attachment label"
  },
  "data": {
    "chatId": "chat_123",
    "messageId": "msg_456",
    "senderId": "uid_sender",
    "chatType": "direct",
    "messageType": "text",
    "clickAction": "/chats/chat_123"
  }
}
```
