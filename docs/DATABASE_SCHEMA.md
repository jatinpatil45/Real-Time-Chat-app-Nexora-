# NEXORA — Canonical Database & Storage Schema

This document defines the unified data model shared by **React Web**, **Native Android**, and **Cloud Functions v2** inside Firebase project `nexora-messaging-app`.

---

## 1. Service Responsibility Matrix

| Service | Plan Status | Data Owned |
| :--- | :--- | :--- |
| **Firebase Authentication** | Free (Spark) | Unified user identity (`uid`), Email/Password credentials, verification state |
| **Cloud Firestore** (`asia-south1`) | Free (Spark) | `users`, `devices`, `blocked`, `chatPrefs`, `usernames`, `chats` (with O(1) cursors), `messages` |
| **Realtime Database** (`asia-southeast1`) | Free (Spark) | Multi-device `/presence/{uid}` with `onDisconnect()`, `/chatMembers/{chatId}`, `/typing/{chatId}/{uid}` |
| **Firebase Storage** | Local Emulator / Blaze Cloud | User avatars, group icons, immutable chat images/videos/audio/documents |
| **Firebase Cloud Messaging** | Free (Spark) | Web Push & Android push notification payloads |

---

## 2. Cloud Firestore Schema

All collections below enforce strict `.keys().hasOnly(...)` field allow-lists in [firestore.rules](../firestore.rules).

### 2.1 `users/{userId}`
Document ID must match `request.auth.uid`. Passwords, roles, and arbitrary extra keys are strictly rejected. `email` must match `request.auth.token.email` on creation and is immutable on update.

```json
{
  "uid": "string (immutable, matches auth.uid)",
  "username": "string (3..30 chars, ^[A-Za-z0-9_.]{3,30}$)",
  "usernameLower": "string (lowercase username, reserved atomically in usernames/{usernameLower})",
  "displayName": "string (1..80 chars)",
  "email": "string (immutable after create)",
  "photoUrl": "string (https?:// URL) | null",
  "bio": "string (0..250 chars)",
  "phoneNumber": "string (optional, <= 30 chars) | null",
  "isOnline": "boolean (optional, mirrored from RTDB /presence)",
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

### 2.2 `users/{userId}/devices/{deviceId}` *(Private — Owner Only)*
Stores multi-device FCM registration tokens (one document per Web browser profile or Android installation).

```json
{
  "token": "string (10..4096 chars, FCM registration token)",
  "platform": "'web' | 'android'",
  "deviceName": "string (optional, <= 140 chars)",
  "appVersion": "string (optional, <= 40 chars)",
  "notificationsEnabled": "boolean",
  "createdAt": "Timestamp",
  "updatedAt": "Timestamp"
}
```

### 2.3 `users/{userId}/blocked/{blockedUserId}` *(Private — Owner Only)*
Tracks blocked users. Enforced server-side by `firestore.rules` (blocks new 1:1 messages in either direction) and `onMessageCreated` (suppresses push notifications).

```json
{
  "blockedUid": "string (must equal document ID, cannot equal userId)",
  "createdAt": "Timestamp"
}
```

### 2.4 `users/{userId}/chatPrefs/{chatId}` *(Private — Owner Only)*
Per-user conversation preferences synchronized live across Web and Android without mutating shared `chats/{chatId}` documents.

```json
{
  "chatId": "string (must equal document ID)",
  "pinned": "boolean",
  "archived": "boolean",
  "muted": "boolean (also respected by FCM Cloud Function onMessageCreated)",
  "updatedAt": "Timestamp"
}
```

### 2.5 `usernames/{usernameLower}`
Guarantees globally unique case-insensitive handles via atomic Firestore transactions (or `reserveUsernameSecure` callable). Updates are forbidden (`allow update: if false`); swaps delete the old doc and create the new doc atomically.

```json
{
  "uid": "string (owner auth.uid)",
  "username": "string (display casing)",
  "usernameLower": "string (matches document ID)",
  "createdAt": "Timestamp"
}
```

### 2.6 `chats/{chatId}`
Represents **1:1 private conversations** (deterministic ID `dm_<minUid>_<maxUid>`) and **group conversations** (`grp_<autoId>`). Uses O(1) per-user `deliveredCursors` and `readCursors` maps (enforced by `onlyOwnCursorUpdated` in `firestore.rules` so users cannot spoof another user's receipts).

```json
{
  "chatId": "dm_uidA_uidB | grp_abc123",
  "type": "'private' | 'group'",
  "members": ["uidA", "uidB"],
  "adminIds": ["uidA"],
  "name": "string (1..100 chars for groups) | null",
  "description": "string (<= 500 chars) | null",
  "photoUrl": "string (https?:// URL) | null",
  "lastMessage": "string (<= 500 chars, no Base64)",
  "lastMessageType": "'text' | 'image' | 'video' | 'audio' | 'document' | 'system' | null",
  "lastMessageSenderId": "string | null",
  "lastMessageAt": "Timestamp | null",
  "unreadCounts": {
    "uidA": 0,
    "uidB": 2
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

### 2.7 `chats/{chatId}/messages/{messageId}`
Paginated via `orderBy('createdAt', 'desc').limit(25)` + `startAfter(cursor)`. Hard deletes are forbidden on clients (`allow delete: if false`); clients cannot create `'system'` messages (Admin SDK only); Base64 payloads are rejected; `media.storagePath` must match `^chats/{chatId}/(images|videos|audio|documents)/{messageId}/.+`.

```json
{
  "messageId": "string (matches document ID, immutable)",
  "senderId": "string (matches auth.uid on create, immutable)",
  "text": "string (1..4000 chars for text; 0..4000 caption for media; '' when soft-deleted)",
  "type": "'text' | 'image' | 'video' | 'audio' | 'document' | 'system'",
  "media": {
    "url": "string (https?:// Firebase Storage download URL)",
    "storagePath": "string (chats/{chatId}/{folder}/{messageId}/{fileName})",
    "fileName": "string (<= 255 chars)",
    "mimeType": "string",
    "sizeBytes": "number (within per-type cap)"
  },
  "createdAt": "Timestamp (serverTimestamp, immutable)",
  "editedAt": "Timestamp | null",
  "replyTo": {
    "messageId": "string",
    "senderId": "string",
    "senderName": "string (<= 80 chars)",
    "text": "string (<= 500 chars)"
  },
  "deleted": "boolean (soft-delete authorized for original sender or trusted admin callable)"
}
```

### 2.8 Composite Indexes (`firestore.indexes.json`)
1. `chats`: `members` (`ARRAY_CONTAINS`) + `updatedAt` (`DESCENDING`) — Inbox ordering.
2. `chats`: `members` (`ARRAY_CONTAINS`) + `type` (`ASCENDING`) + `updatedAt` (`DESCENDING`) — Group/private chat filtering.
3. `messages` (subcollection): `type` (`ASCENDING`) + `createdAt` (`DESCENDING`) — Shared media gallery queries.

---

## 3. Firebase Realtime Database Schema

Enforced by [database.rules.json](../database.rules.json) (default `.read: false`, `.write: false`; timestamps bounded to `<= now + 60000`).

```json
{
  "presence": {
    "{userId}": {
      "lastSeen": 1796561766927,
      "connections": {
        "{connId}": {
          "platform": "web | android",
          "connectedAt": 1796561766886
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
        "displayName": "Alice Web",
        "updatedAt": 1796561770000
      }
    }
  }
}
```

- A user is **online** iff `/presence/{userId}/connections` has at least 1 child entry.
- Every client attaches `onDisconnect(connRef).remove()` and `onDisconnect(lastSeenRef).set(ServerValue.TIMESTAMP)` on `.info/connected`, and `onDisconnect(typingRef).remove()` while typing.

---

## 4. Firebase Storage Path Schema

Enforced by [storage.rules](../storage.rules) (verified in local Storage Emulator). Chat attachments require `resource == null` on `create` and `allow update: if false` so uploaded binaries are **immutable**.

| Path Pattern | Allowed MIME Types | Max Size | Read | Create / Update | Delete |
| :--- | :--- | :---: | :--- | :--- | :--- |
| `avatars/{userId}/{fileName}` | `image/jpeg`, `image/png`, `image/webp` | 5 MB | Signed-in users | Owner only | Owner only |
| `groups/{chatId}/avatar/{fileName}` | `image/jpeg`, `image/png`, `image/webp` | 5 MB | Chat members | Group admins | Group admins |
| `chats/{chatId}/images/{messageId}/{fileName}` | `image/jpeg`, `image/png`, `image/webp`, `image/gif` | 10 MB | Chat members | Create only (`resource == null`), chat members | Original sender or group admin |
| `chats/{chatId}/videos/{messageId}/{fileName}` | `video/mp4`, `video/webm`, `video/quicktime` | 50 MB | Chat members | Create only (`resource == null`), chat members | Original sender or group admin |
| `chats/{chatId}/audio/{messageId}/{fileName}` | `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/webm`, `audio/wav`, `audio/aac`, `audio/x-m4a` | 15 MB | Chat members | Create only (`resource == null`), chat members | Original sender or group admin |
| `chats/{chatId}/documents/{messageId}/{fileName}` | PDF, TXT, DOC/DOCX, XLS/XLSX, PPT/PPTX, ZIP | 25 MB | Chat members | Create only (`resource == null`), chat members | Original sender or group admin |

---

## 5. FCM Push Notification Payload Contract

Dispatched by `onMessageCreated` ([functions/src/index.ts](../functions/src/index.ts)) to every unmuted, unblocked recipient device under `users/{recipientUid}/devices`:

```json
{
  "notification": {
    "title": "Sender Name (or 'Sender in Group Name')",
    "body": "Message preview or attachment label"
  },
  "data": {
    "chatId": "dm_uidA_uidB | grp_abc123",
    "messageId": "msg_456",
    "senderId": "uid_sender",
    "chatType": "private | group",
    "messageType": "text | image | video | audio | document",
    "title": "Sender Name",
    "body": "Message preview",
    "clickAction": "/#/messages/{chatId}"
  },
  "android": {
    "priority": "high",
    "notification": {
      "channelId": "nexora_messages",
      "tag": "{chatId}",
      "clickAction": "NEXORA_OPEN_CHAT"
    }
  },
  "webpush": {
    "headers": { "Urgency": "high" },
    "fcmOptions": { "link": "/#/messages/{chatId}" }
  }
}
```
