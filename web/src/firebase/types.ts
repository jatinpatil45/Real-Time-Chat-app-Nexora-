/**
 * NEXORA Messaging Application — Canonical Firebase Data Types
 * Shared TypeScript contracts for Cloud Firestore, Realtime Database,
 * Firebase Storage metadata, and FCM notification payloads.
 */

export type PlatformType = 'web' | 'android';

export type ChatType = 'direct' | 'group';

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'system';

export type LastSeenVisibility = 'everyone' | 'contacts' | 'nobody';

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

/** Embedded last-message preview on chats/{chatId} */
export interface ChatLastMessagePreview {
  messageId: string;
  text: string;
  type: MessageType;
  senderId: string;
  sentAt: FirestoreTimestampLike;
}

/** Collection: chats/{chatId} */
export interface ChatDocument {
  type: ChatType;
  participantIds: string[];
  adminIds: string[];
  /** Deterministic sorted "uidA_uidB" key for 1:1 chats; null for groups */
  directKey: string | null;
  name: string | null;
  description: string | null;
  photoURL: string | null;
  createdBy: string;
  createdAt: FirestoreTimestampLike;
  updatedAt: FirestoreTimestampLike;
  lastMessage: ChatLastMessagePreview | null;
  /** Map of participant UID -> unread message count */
  unreadCounts: Record<string, number>;
}

/** Attachment metadata embedded on media messages */
export interface MessageMediaAttachment {
  url: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationMs?: number;
  thumbnailUrl?: string;
}

/** Subcollection: chats/{chatId}/messages/{messageId} */
export interface ChatMessage {
  chatId: string;
  senderId: string;
  type: MessageType;
  text: string | null;
  media: MessageMediaAttachment | null;
  replyToMessageId: string | null;
  /** Map of emoji -> array of reacting UIDs */
  reactions: Record<string, string[]>;
  deliveredTo: string[];
  readBy: string[];
  editedAt: FirestoreTimestampLike | null;
  deletedForEveryone: boolean;
  deletedFor: string[];
  createdAt: FirestoreTimestampLike;
}

/** Realtime Database: /status/{userId} */
export interface UserPresenceNode {
  state: 'online' | 'offline';
  lastChanged: number;
  platform: PlatformType;
  connections?: Record<string, boolean>;
}

/** Realtime Database: /typing/{chatId}/{userId} */
export interface TypingIndicatorNode {
  isTyping: boolean;
  updatedAt: number;
}
