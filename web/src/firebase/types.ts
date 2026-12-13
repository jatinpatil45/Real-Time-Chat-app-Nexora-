/**
 * NEXORA Messaging Application — Canonical Firebase Data Types
 * Shared TypeScript contracts for Cloud Firestore, Realtime Database,
 * Firebase Storage metadata, and FCM notification payloads.
 */

export type PlatformType = 'web' | 'android';

export type ChatType = 'private' | 'group';

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'system';

export type LastSeenVisibility = 'everyone' | 'contacts' | 'nobody';

export type WallpaperType = 'default' | 'solid' | 'gradient' | 'preset' | 'custom';

export interface FirestoreTimestampLike {
  seconds: number;
  nanoseconds: number;
  toDate?: () => Date;
}

/** Collection: users/{userId} */
export interface UserProfile {
  uid: string;
  username: string;
  usernameLower: string;
  displayName: string;
  email: string;
  photoUrl: string | null;
  bio: string;
  phoneNumber?: string | null;
  isOnline?: boolean;
  settings?: {
    readReceipts: boolean;
    lastSeenVisibility: LastSeenVisibility;
    notificationsEnabled: boolean;
  };
  createdAt: FirestoreTimestampLike;
  updatedAt: FirestoreTimestampLike;
  lastSeen: FirestoreTimestampLike;
}

/** Subcollection: users/{userId}/devices/{deviceId} (private to owner) */
export interface UserDeviceToken {
  token: string;
  platform: PlatformType;
  deviceName?: string;
  appVersion?: string;
  notificationsEnabled: boolean;
  createdAt: FirestoreTimestampLike;
  updatedAt: FirestoreTimestampLike;
}

/** Subcollection: users/{userId}/blocked/{blockedUserId} (private to owner) */
export interface BlockedUserRecord {
  blockedUid: string;
  createdAt: FirestoreTimestampLike;
}

/** Collection: usernames/{usernameLower} (enforces globally unique handles) */
export interface UsernameReservation {
  uid: string;
  username: string;
  usernameLower: string;
  createdAt: FirestoreTimestampLike;
}

/** Subcollection: users/{userId}/chatPrefs/{chatId} (private to owner) */
export interface UserChatPrefs {
  chatId: string;
  pinned: boolean;
  archived: boolean;
  muted: boolean;
  updatedAt: FirestoreTimestampLike;
  wallpaperType?: WallpaperType;
  wallpaperColor?: string | null;
  wallpaperImageUrl?: string | null;
  wallpaperUpdatedAt?: FirestoreTimestampLike | null;
  clearedAt?: FirestoreTimestampLike | null;
}

/** Link item automatically extracted from a chat text message */
export interface SharedLinkItem {
  id: string;
  url: string;
  domain: string;
  title: string;
  messageId: string;
  senderId: string;
  messageText: string;
  createdAt: FirestoreTimestampLike | null;
}

/** Collection: chats/{chatId} */
export interface ChatDocument {
  chatId: string;
  type: ChatType;
  members: string[];
  lastMessage: string;
  lastMessageType: MessageType | null;
  lastMessageSenderId?: string | null;
  lastMessageAt: FirestoreTimestampLike | null;
  unreadCounts: Record<string, number>;
  /** Efficient per-user delivery & read cursors (no O(N) historical message writes) */
  deliveredCursors?: Record<string, FirestoreTimestampLike>;
  readCursors?: Record<string, FirestoreTimestampLike>;
  createdBy: string;
  createdAt: FirestoreTimestampLike;
  updatedAt: FirestoreTimestampLike;
  adminIds?: string[];
  name?: string | null;
  description?: string | null;
  photoUrl?: string | null;
}

/** Media attachment metadata stored in Firestore (actual binary lives in Firebase Storage) */
export interface MediaAttachmentMetadata {
  url: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** Reply reference embedded on a message */
export interface ReplyToSnapshot {
  messageId: string;
  senderId: string;
  senderName: string;
  text: string;
}

/** Subcollection: chats/{chatId}/messages/{messageId} */
export interface ChatMessage {
  messageId: string;
  senderId: string;
  text: string;
  type: MessageType;
  media?: MediaAttachmentMetadata | null;
  createdAt: FirestoreTimestampLike | null;
  editedAt: FirestoreTimestampLike | null;
  replyTo: ReplyToSnapshot | null;
  deleted: boolean;
}

/** Realtime Database: /presence/{userId} (multi-device connection map + lastSeen) */
export interface UserPresenceRecord {
  lastSeen?: number;
  connections?: Record<string, { platform: PlatformType; connectedAt: number }>;
}

export interface ComputedPresence {
  isOnline: boolean;
  activeDeviceCount: number;
  lastSeen: number | null;
}

/** Realtime Database: /typing/{chatId}/{userId} */
export interface TypingIndicatorNode {
  isTyping: boolean;
  displayName?: string;
  updatedAt: number;
}
