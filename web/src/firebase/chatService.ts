import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import type { ChatDocument, ChatMessage, ReplyToSnapshot, UserProfile } from './types';

export const MESSAGE_PAGE_SIZE = 25;
const BASE64_DATA_URI_REGEX = /data:[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+;base64,/i;

export function buildPrivateChatId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

export function validateMessageText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return 'Message cannot be empty.';
  }
  if (trimmed.length > 4000) {
    return 'Message cannot exceed 4,000 characters.';
  }
  if (BASE64_DATA_URI_REGEX.test(trimmed)) {
    return 'Files cannot be sent as Base64 text in Firestore.';
  }
  return null;
}

/**
 * Searches registered NEXORA users by username prefix (case-insensitive via usernameLower).
 * When query is blank, returns up to 20 discoverable users ordered by usernameLower.
 */
export async function searchUsersByUsername(
  searchText: string,
  excludeUid: string,
): Promise<UserProfile[]> {
  const prefix = searchText.trim().replace(/^@/, '').toLowerCase();
  const usersRef = collection(db, 'users');

  const q = prefix
    ? query(
        usersRef,
        where('usernameLower', '>=', prefix),
        where('usernameLower', '<=', `${prefix}\uf8ff`),
        orderBy('usernameLower', 'asc'),
        limit(25),
      )
    : query(usersRef, orderBy('usernameLower', 'asc'), limit(25));

  const snap = await getDocs(q);
  return snap.docs
    .map((d) => d.data() as UserProfile)
    .filter((u) => u.uid !== excludeUid);
}

/**
 * Atomically retrieves an existing 1:1 private chat or creates one with a deterministic
 * chatId (dm_<minUid>_<maxUid>) so duplicate private conversations cannot occur.
 */
export async function getOrCreatePrivateChat(
  currentUid: string,
  otherUid: string,
): Promise<string> {
  if (!currentUid || !otherUid || currentUid === otherUid) {
    throw new Error('Cannot start a private chat with yourself.');
  }

  const members = [currentUid, otherUid].sort();
  const chatId = `dm_${members[0]}_${members[1]}`;
  const chatRef = doc(db, 'chats', chatId);

  await runTransaction(db, async (tx) => {
    const existing = await tx.get(chatRef);
    if (existing.exists()) {
      return;
    }

    const now = serverTimestamp();
    tx.set(chatRef, {
      chatId,
      type: 'private',
      members,
      lastMessage: '',
      lastMessageType: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unreadCounts: {
        [members[0]]: 0,
        [members[1]]: 0,
      },
      createdBy: currentUid,
      createdAt: now,
      updatedAt: now,
    });
  });

  return chatId;
}

/**
 * Subscribes in real time to all chats the user is a member of, ordered by recent activity.
 */
export function subscribeUserChats(
  uid: string,
  onChats: (chats: ChatDocument[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'chats'),
    where('members', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );

  return onSnapshot(
    q,
    (snap) => {
      const chats = snap.docs.map((d) => d.data() as ChatDocument);
      onChats(chats);
    },
    (err) => onError?.(err),
  );
}

/**
 * Subscribes to a single user profile document in real time.
 */
export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: UserProfile | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onProfile(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    () => onProfile(null),
  );
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

export interface MessagePageSnapshot {
  messages: ChatMessage[];
  oldestDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Real-time listener for the newest page of messages (descending in Firestore,
 * returned in chronological oldest-to-newest order for UI rendering).
 */
export function subscribeLatestMessages(
  chatId: string,
  pageSize: number,
  onPage: (page: MessagePageSnapshot) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(pageSize),
  );

  return onSnapshot(
    q,
    (snap) => {
      const docs = snap.docs;
      const oldestDoc = docs.length > 0 ? docs[docs.length - 1] : null;
      const messages = docs
        .map((d) => d.data() as ChatMessage)
        .reverse();
      onPage({
        messages,
        oldestDoc,
        hasMore: docs.length >= pageSize,
      });
    },
    (err) => onError?.(err),
  );
}

/**
 * Cursor-based pagination loading older messages before `oldestDoc`.
 */
export async function loadOlderMessages(
  chatId: string,
  oldestDoc: QueryDocumentSnapshot<DocumentData>,
  pageSize: number = MESSAGE_PAGE_SIZE,
): Promise<MessagePageSnapshot> {
  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'desc'),
    startAfter(oldestDoc),
    limit(pageSize),
  );

  const snap = await getDocs(q);
  const docs = snap.docs;
  const nextOldest = docs.length > 0 ? docs[docs.length - 1] : null;
  const messages = docs.map((d) => d.data() as ChatMessage).reverse();

  return {
    messages,
    oldestDoc: nextOldest,
    hasMore: docs.length >= pageSize,
  };
}

export interface SendTextMessageParams {
  chatId: string;
  senderId: string;
  recipientId: string;
  text: string;
  replyTo?: ReplyToSnapshot | null;
}

/**
 * Atomically writes a new text message with server timestamps and updates the parent
 * chat preview + increments the recipient's unread counter.
 */
export async function sendTextMessage(params: SendTextMessageParams): Promise<string> {
  const validationError = validateMessageText(params.text);
  if (validationError) {
    throw new Error(validationError);
  }

  const trimmed = params.text.trim();
  const messagesCol = collection(db, 'chats', params.chatId, 'messages');
  const messageRef = doc(messagesCol);
  const chatRef = doc(db, 'chats', params.chatId);
  const now = serverTimestamp();

  const sanitizedReply: ReplyToSnapshot | null = params.replyTo
    ? {
        messageId: params.replyTo.messageId,
        senderId: params.replyTo.senderId,
        senderName: params.replyTo.senderName.slice(0, 80),
        text: params.replyTo.text.slice(0, 200),
      }
    : null;

  const batch = writeBatch(db);
  batch.set(messageRef, {
    messageId: messageRef.id,
    senderId: params.senderId,
    text: trimmed,
    type: 'text',
    createdAt: now,
    editedAt: null,
    replyTo: sanitizedReply,
    deleted: false,
  });

  batch.update(chatRef, {
    lastMessage: trimmed.slice(0, 140),
    lastMessageType: 'text',
    lastMessageSenderId: params.senderId,
    lastMessageAt: now,
    updatedAt: now,
    [`unreadCounts.${params.recipientId}`]: increment(1),
  });

  await batch.commit();
  return messageRef.id;
}

export async function markChatAsRead(chatId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'chats', chatId), {
    [`unreadCounts.${uid}`]: 0,
  });
}

export async function editTextMessage(params: {
  chatId: string;
  messageId: string;
  newText: string;
  isLatestMessage: boolean;
}): Promise<void> {
  const validationError = validateMessageText(params.newText);
  if (validationError) {
    throw new Error(validationError);
  }

  const trimmed = params.newText.trim();
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'chats', params.chatId, 'messages', params.messageId), {
    text: trimmed,
    editedAt: now,
    deleted: false,
  });

  if (params.isLatestMessage) {
    batch.update(doc(db, 'chats', params.chatId), {
      lastMessage: trimmed.slice(0, 140),
      updatedAt: now,
    });
  }

  await batch.commit();
}

export async function deleteOwnMessage(params: {
  chatId: string;
  messageId: string;
  isLatestMessage: boolean;
}): Promise<void> {
  const now = serverTimestamp();
  const batch = writeBatch(db);

  batch.update(doc(db, 'chats', params.chatId, 'messages', params.messageId), {
    deleted: true,
    text: '',
    editedAt: now,
  });

  if (params.isLatestMessage) {
    batch.update(doc(db, 'chats', params.chatId), {
      lastMessage: 'Message deleted',
      updatedAt: now,
    });
  }

  await batch.commit();
}
