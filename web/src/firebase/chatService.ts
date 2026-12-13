import {
  collection,
  deleteDoc,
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
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';
import {
  uploadChatMediaWithProgress,
  uploadGroupAvatarWithProgress,
  type MediaMessageKind,
} from './mediaService';
import {
  addChatMembersInRtdb,
  removeChatMemberInRtdb,
  syncChatMembersInRtdb,
} from './presence';
import type {
  ChatDocument,
  ChatMessage,
  ReplyToSnapshot,
  UserChatPrefs,
  UserProfile,
  WallpaperType,
} from './types';

export const MESSAGE_PAGE_SIZE = 25;
const BASE64_DATA_URI_REGEX = /data:[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+;base64,/i;

export function buildPrivateChatId(uidA: string, uidB: string): string {
  const [first, second] = [uidA, uidB].sort();
  return `dm_${first}_${second}`;
}

/**
 * Returns true if a chat should appear in the Messages list and Frequently Contacted:
 * - Group chats are always shown once created.
 * - Private 1:1 chats are only shown once at least one message has been exchanged.
 */
export function hasChatActivity(chat: Pick<ChatDocument, 'type' | 'lastMessage' | 'lastMessageAt'>): boolean {
  if (chat.type === 'group') return true;
  return Boolean(chat.lastMessageAt) || Boolean(chat.lastMessage?.trim());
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

export const MAX_GROUP_MEMBERS = 256;

export async function searchUsersByUsername(
  searchText: string,
  excludeUid: string,
): Promise<UserProfile[]> {
  const cleaned = searchText.trim();
  const normalized = cleaned.replace(/^@/, '').toLowerCase();
  const usersRef = collection(db, 'users');

  // Query directory (up to 100 registered users) + prefix username match so searching by
  // display name OR @username works dynamically without exposing private email/phone fields.
  const queries = [query(usersRef, orderBy('usernameLower', 'asc'), limit(100))];
  if (normalized) {
    queries.push(
      query(
        usersRef,
        where('usernameLower', '>=', normalized),
        where('usernameLower', '<=', `${normalized}\uf8ff`),
        orderBy('usernameLower', 'asc'),
        limit(50),
      ),
    );
  }

  const snaps = await Promise.all(queries.map((q) => getDocs(q)));
  const byUid = new Map<string, UserProfile>();
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const profile = d.data() as UserProfile;
      if (profile.uid && profile.uid !== excludeUid) {
        byUid.set(profile.uid, profile);
      }
    }
  }

  const all = Array.from(byUid.values());
  if (!normalized) return all;

  return all.filter((u) => {
    const uname = (u.usernameLower || u.username || '').toLowerCase();
    const dname = (u.displayName || '').toLowerCase();
    return uname.includes(normalized) || dname.includes(normalized);
  });
}

/**
 * Atomically retrieves an existing 1:1 private chat or creates one with a deterministic
 * dm_<minUid>_<maxUid> ID, and mirrors membership to RTDB for typing indicators.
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
    if (existing.exists()) return;

    const now = serverTimestamp();
    tx.set(chatRef, {
      chatId,
      type: 'private',
      members,
      lastMessage: '',
      lastMessageType: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unreadCounts: { [members[0]]: 0, [members[1]]: 0 },
      deliveredCursors: {},
      readCursors: {},
      createdBy: currentUid,
      createdAt: now,
      updatedAt: now,
    });
  });

  await syncChatMembersInRtdb(chatId, members);
  return chatId;
}

// ============================================================================
// PHASE 5 — GROUP CHAT MANAGEMENT
// ============================================================================
export function generatePendingGroupChatId(creatorUid: string): string {
  const rawId = doc(collection(db, 'chats')).id.replace(/[^A-Za-z0-9]/g, '');
  return `grp_${creatorUid}_${rawId}`;
}

export async function createGroupChat(params: {
  creatorUid: string;
  name: string;
  description?: string;
  memberUids: string[];
  avatarFile?: File | null;
  pendingChatId?: string;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const cleanName = params.name.trim();
  const cleanDesc = (params.description ?? '').trim();
  if (cleanName.length < 1 || cleanName.length > 100) {
    throw new Error('Group name must be between 1 and 100 characters.');
  }
  if (cleanDesc.length > 500) {
    throw new Error('Group description must be 500 characters or fewer.');
  }

  const cleanedMembers = params.memberUids
    .map((id) => id.trim())
    .filter((id) => Boolean(id) && id !== params.creatorUid);
  const uniqueMembers = Array.from(new Set([params.creatorUid, ...cleanedMembers]));
  if (uniqueMembers.length < 2) {
    throw new Error('Select at least one other participant to create a group.');
  }
  if (uniqueMembers.length > MAX_GROUP_MEMBERS) {
    throw new Error(`Groups can have at most ${MAX_GROUP_MEMBERS} members.`);
  }

  const chatId = params.pendingChatId?.startsWith(`grp_${params.creatorUid}_`)
    ? params.pendingChatId
    : generatePendingGroupChatId(params.creatorUid);
  const chatRef = doc(db, 'chats', chatId);
  const creatorPrefsRef = doc(db, 'users', params.creatorUid, 'chatPrefs', chatId);

  const unreadCounts: Record<string, number> = {};
  for (const uid of uniqueMembers) {
    unreadCounts[uid] = 0;
  }

  // Idempotent atomic transaction prevents duplicate group creation on double-tap/retry
  // and initializes the creator's chatPrefs entry alongside the group document.
  await runTransaction(db, async (tx) => {
    const existing = await tx.get(chatRef);
    if (existing.exists()) return;

    const now = serverTimestamp();
    tx.set(chatRef, {
      chatId,
      type: 'group',
      members: uniqueMembers,
      adminIds: [params.creatorUid],
      name: cleanName,
      description: cleanDesc,
      photoUrl: null,
      lastMessage: `Group "${cleanName}" created`,
      lastMessageType: 'system',
      lastMessageSenderId: params.creatorUid,
      lastMessageAt: now,
      unreadCounts,
      deliveredCursors: {},
      readCursors: {},
      createdBy: params.creatorUid,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(creatorPrefsRef, {
      chatId,
      pinned: false,
      archived: false,
      muted: false,
      updatedAt: now,
    });
  });

  await syncChatMembersInRtdb(chatId, uniqueMembers);

  if (params.avatarFile) {
    const photoUrl = await uploadGroupAvatarWithProgress({
      chatId,
      file: params.avatarFile,
      onProgress: params.onProgress,
    });
    await updateDoc(chatRef, { photoUrl, updatedAt: serverTimestamp() });
  }

  return chatId;
}

export async function updateGroupDetails(params: {
  chatId: string;
  name: string;
  description: string;
  avatarFile?: File | null;
  onProgress?: (percent: number) => void;
}): Promise<void> {
  const cleanName = params.name.trim();
  const cleanDesc = params.description.trim();
  if (cleanName.length < 1 || cleanName.length > 100) {
    throw new Error('Group name must be 1–100 characters.');
  }
  if (cleanDesc.length > 500) {
    throw new Error('Group description must be 500 characters or fewer.');
  }

  const patch: Record<string, unknown> = {
    name: cleanName,
    description: cleanDesc,
    updatedAt: serverTimestamp(),
  };

  if (params.avatarFile) {
    patch.photoUrl = await uploadGroupAvatarWithProgress({
      chatId: params.chatId,
      file: params.avatarFile,
      onProgress: params.onProgress,
    });
  }

  await updateDoc(doc(db, 'chats', params.chatId), patch);
}

export async function addGroupMembers(chatId: string, newMemberUids: string[]): Promise<void> {
  if (newMemberUids.length === 0) return;
  const chatRef = doc(db, 'chats', chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(chatRef);
    if (!snap.exists()) throw new Error('Group not found.');
    const data = snap.data() as ChatDocument;
    const mergedMembers = Array.from(new Set([...data.members, ...newMemberUids]));
    const nextUnread = { ...(data.unreadCounts ?? {}) };
    for (const uid of newMemberUids) {
      if (typeof nextUnread[uid] !== 'number') nextUnread[uid] = 0;
    }
    tx.update(chatRef, {
      members: mergedMembers,
      unreadCounts: nextUnread,
      updatedAt: serverTimestamp(),
    });
  });
  await addChatMembersInRtdb(chatId, newMemberUids);
}

export async function removeGroupMember(chatId: string, targetUid: string): Promise<void> {
  const chatRef = doc(db, 'chats', chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(chatRef);
    if (!snap.exists()) throw new Error('Group not found.');
    const data = snap.data() as ChatDocument;
    const nextMembers = data.members.filter((m) => m !== targetUid);
    const nextAdmins = (data.adminIds ?? []).filter((a) => a !== targetUid);
    if (nextMembers.length === 0 || nextAdmins.length === 0) {
      throw new Error('Group must retain at least one admin.');
    }
    tx.update(chatRef, {
      members: nextMembers,
      adminIds: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  });
  await removeChatMemberInRtdb(chatId, targetUid);
}

export async function setGroupAdminRole(
  chatId: string,
  targetUid: string,
  makeAdmin: boolean,
): Promise<void> {
  const chatRef = doc(db, 'chats', chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(chatRef);
    if (!snap.exists()) throw new Error('Group not found.');
    const data = snap.data() as ChatDocument;
    const currentAdmins = new Set(data.adminIds ?? []);
    if (makeAdmin) {
      currentAdmins.add(targetUid);
    } else {
      currentAdmins.delete(targetUid);
      if (currentAdmins.size === 0) {
        throw new Error('At least one admin must remain in the group.');
      }
    }
    tx.update(chatRef, {
      adminIds: Array.from(currentAdmins),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function leaveGroupChat(chatId: string, uid: string): Promise<void> {
  const chatRef = doc(db, 'chats', chatId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(chatRef);
    if (!snap.exists()) return;
    const data = snap.data() as ChatDocument;
    const nextMembers = data.members.filter((m) => m !== uid);
    let nextAdmins = (data.adminIds ?? []).filter((a) => a !== uid);
    if (nextMembers.length > 0 && nextAdmins.length === 0) {
      nextAdmins = [nextMembers[0]];
    }
    tx.update(chatRef, {
      members: nextMembers,
      adminIds: nextAdmins,
      updatedAt: serverTimestamp(),
    });
  });
  await removeChatMemberInRtdb(chatId, uid);
}

// ============================================================================
// REAL-TIME LISTENERS & PAGINATION
// ============================================================================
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
    (snap) => onChats(snap.docs.map((d) => d.data() as ChatDocument)),
    (err) => onError?.(err),
  );
}

export function subscribeUserProfile(
  uid: string,
  onProfile: (profile: UserProfile | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => onProfile(snap.exists() ? (snap.data() as UserProfile) : null),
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
      onPage({
        messages: docs.map((d) => d.data() as ChatMessage).reverse(),
        oldestDoc: docs.length > 0 ? docs[docs.length - 1] : null,
        hasMore: docs.length >= pageSize,
      });
    },
    (err) => onError?.(err),
  );
}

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
  return {
    messages: docs.map((d) => d.data() as ChatMessage).reverse(),
    oldestDoc: docs.length > 0 ? docs[docs.length - 1] : null,
    hasMore: docs.length >= pageSize,
  };
}

// ============================================================================
// SEND TEXT & MEDIA MESSAGES, CURSORS, PREFERENCES & USER BLOCKING
// ============================================================================
export interface SendTextMessageParams {
  chatId: string;
  senderId: string;
  recipientIds: string[];
  text: string;
  replyTo?: ReplyToSnapshot | null;
}

export async function sendTextMessage(params: SendTextMessageParams): Promise<string> {
  const validationError = validateMessageText(params.text);
  if (validationError) throw new Error(validationError);

  const trimmed = params.text.trim();
  const chatRef = doc(db, 'chats', params.chatId);

  // Lazy private chat creation: ensure chats/dm_* exists only when the first message is actually sent
  if (params.chatId.startsWith('dm_') && params.recipientIds.length === 1) {
    const existingChat = await getDoc(chatRef);
    if (!existingChat.exists()) {
      await getOrCreatePrivateChat(params.senderId, params.recipientIds[0]);
    }
  }

  const messageRef = doc(collection(db, 'chats', params.chatId, 'messages'));
  const now = serverTimestamp();

  const sanitizedReply: ReplyToSnapshot | null = params.replyTo
    ? {
        messageId: params.replyTo.messageId,
        senderId: params.replyTo.senderId,
        senderName: params.replyTo.senderName.slice(0, 80),
        text: params.replyTo.text.slice(0, 200),
      }
    : null;

  const chatPatch: Record<string, unknown> = {
    lastMessage: trimmed.slice(0, 140),
    lastMessageType: 'text',
    lastMessageSenderId: params.senderId,
    lastMessageAt: now,
    updatedAt: now,
    [`deliveredCursors.${params.senderId}`]: now,
    [`readCursors.${params.senderId}`]: now,
  };
  for (const recipientUid of params.recipientIds) {
    if (recipientUid && recipientUid !== params.senderId) {
      chatPatch[`unreadCounts.${recipientUid}`] = increment(1);
    }
  }

  const batch = writeBatch(db);
  batch.set(messageRef, {
    messageId: messageRef.id,
    senderId: params.senderId,
    text: trimmed,
    type: 'text',
    media: null,
    createdAt: now,
    editedAt: null,
    replyTo: sanitizedReply,
    deleted: false,
  });
  batch.update(chatRef, chatPatch);
  await batch.commit();
  return messageRef.id;
}

function previewForMedia(kind: MediaMessageKind, fileName: string, caption: string): string {
  const cleanCaption = caption.trim();
  if (cleanCaption) return cleanCaption.slice(0, 140);
  switch (kind) {
    case 'image':
      return 'Photo';
    case 'video':
      return 'Video';
    case 'audio':
      return 'Audio message';
    case 'document':
      return `Document: ${fileName}`.slice(0, 140);
  }
}

export async function sendMediaMessage(params: {
  chatId: string;
  senderId: string;
  recipientIds: string[];
  file: File;
  caption?: string;
  replyTo?: ReplyToSnapshot | null;
  onProgress?: (percent: number) => void;
}): Promise<string> {
  const caption = (params.caption ?? '').trim();
  if (caption && BASE64_DATA_URI_REGEX.test(caption)) {
    throw new Error('Base64 file data cannot be stored in Firestore.');
  }

  const chatRef = doc(db, 'chats', params.chatId);

  // Lazy private chat creation: ensure chats/dm_* exists before uploading/sending the first media message
  if (params.chatId.startsWith('dm_') && params.recipientIds.length === 1) {
    const existingChat = await getDoc(chatRef);
    if (!existingChat.exists()) {
      await getOrCreatePrivateChat(params.senderId, params.recipientIds[0]);
    }
  }

  const messageRef = doc(collection(db, 'chats', params.chatId, 'messages'));
  const { kind, media } = await uploadChatMediaWithProgress({
    chatId: params.chatId,
    messageId: messageRef.id,
    file: params.file,
    onProgress: params.onProgress,
  });

  const now = serverTimestamp();

  const sanitizedReply: ReplyToSnapshot | null = params.replyTo
    ? {
        messageId: params.replyTo.messageId,
        senderId: params.replyTo.senderId,
        senderName: params.replyTo.senderName.slice(0, 80),
        text: params.replyTo.text.slice(0, 200),
      }
    : null;

  const chatPatch: Record<string, unknown> = {
    lastMessage: previewForMedia(kind, media.fileName, caption),
    lastMessageType: kind,
    lastMessageSenderId: params.senderId,
    lastMessageAt: now,
    updatedAt: now,
    [`deliveredCursors.${params.senderId}`]: now,
    [`readCursors.${params.senderId}`]: now,
  };
  for (const recipientUid of params.recipientIds) {
    if (recipientUid && recipientUid !== params.senderId) {
      chatPatch[`unreadCounts.${recipientUid}`] = increment(1);
    }
  }

  const batch = writeBatch(db);
  batch.set(messageRef, {
    messageId: messageRef.id,
    senderId: params.senderId,
    text: caption,
    type: kind,
    media,
    createdAt: now,
    editedAt: null,
    replyTo: sanitizedReply,
    deleted: false,
  });
  batch.update(chatRef, chatPatch);
  await batch.commit();
  return messageRef.id;
}

/** O(1) per-user delivery cursor update on chats/{chatId} */
export async function markChatDelivered(chatId: string, uid: string): Promise<void> {
  await updateDoc(doc(db, 'chats', chatId), {
    [`deliveredCursors.${uid}`]: serverTimestamp(),
  });
}

/** O(1) per-user read cursor & unread counter clear on chats/{chatId} */
export async function markChatAsRead(chatId: string, uid: string): Promise<void> {
  const now = serverTimestamp();
  await updateDoc(doc(db, 'chats', chatId), {
    [`unreadCounts.${uid}`]: 0,
    [`deliveredCursors.${uid}`]: now,
    [`readCursors.${uid}`]: now,
  });
}

export async function editTextMessage(params: {
  chatId: string;
  messageId: string;
  newText: string;
  isLatestMessage: boolean;
}): Promise<void> {
  const validationError = validateMessageText(params.newText);
  if (validationError) throw new Error(validationError);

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
    media: null,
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

// ============================================================================
// PHASE 4 — PER-USER CHAT PREFERENCES (PIN, ARCHIVE, MUTE) & BLOCKING
// ============================================================================
export function subscribeUserChatPrefs(
  uid: string,
  callback: (prefsByChatId: Record<string, UserChatPrefs>) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', uid, 'chatPrefs'),
    (snap) => {
      const map: Record<string, UserChatPrefs> = {};
      snap.docs.forEach((d) => {
        map[d.id] = d.data() as UserChatPrefs;
      });
      callback(map);
    },
    () => callback({}),
  );
}

export async function updateChatPrefs(
  uid: string,
  chatId: string,
  current: Partial<UserChatPrefs> | undefined,
  patch: Partial<Pick<UserChatPrefs, 'pinned' | 'archived' | 'muted'>>,
): Promise<void> {
  const payload: Record<string, unknown> = {
    chatId,
    pinned: patch.pinned ?? current?.pinned ?? false,
    archived: patch.archived ?? current?.archived ?? false,
    muted: patch.muted ?? current?.muted ?? false,
    updatedAt: serverTimestamp(),
  };
  // Preserve per-chat wallpaper and clear-chat timestamp when toggling pin/archive/mute
  if (current?.wallpaperType !== undefined) payload.wallpaperType = current.wallpaperType;
  if (current?.wallpaperColor !== undefined) payload.wallpaperColor = current.wallpaperColor;
  if (current?.wallpaperImageUrl !== undefined) payload.wallpaperImageUrl = current.wallpaperImageUrl;
  if (current?.wallpaperUpdatedAt !== undefined) payload.wallpaperUpdatedAt = current.wallpaperUpdatedAt;
  if (current?.clearedAt !== undefined) payload.clearedAt = current.clearedAt;

  await setDoc(doc(db, 'users', uid, 'chatPrefs', chatId), payload);
}

/**
 * Saves per-user, per-conversation wallpaper settings under users/{uid}/chatPrefs/{chatId}.
 * Strictly owner-isolated so the other participant never sees this user's wallpaper.
 */
export async function updateChatWallpaper(
  uid: string,
  chatId: string,
  current: Partial<UserChatPrefs> | undefined,
  wallpaper: {
    wallpaperType: WallpaperType;
    wallpaperColor: string | null;
    wallpaperImageUrl: string | null;
  },
): Promise<void> {
  if (
    wallpaper.wallpaperImageUrl &&
    BASE64_DATA_URI_REGEX.test(wallpaper.wallpaperImageUrl)
  ) {
    throw new Error('Base64 wallpaper images cannot be stored in Firestore.');
  }

  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    chatId,
    pinned: current?.pinned ?? false,
    archived: current?.archived ?? false,
    muted: current?.muted ?? false,
    wallpaperType: wallpaper.wallpaperType,
    wallpaperColor: wallpaper.wallpaperColor,
    wallpaperImageUrl: wallpaper.wallpaperImageUrl,
    wallpaperUpdatedAt: now,
    updatedAt: now,
  };
  if (current?.clearedAt !== undefined) {
    payload.clearedAt = current.clearedAt;
  }

  await setDoc(doc(db, 'users', uid, 'chatPrefs', chatId), payload);
}

export async function resetChatWallpaper(
  uid: string,
  chatId: string,
  current: Partial<UserChatPrefs> | undefined,
): Promise<void> {
  await updateChatWallpaper(uid, chatId, current, {
    wallpaperType: 'default',
    wallpaperColor: null,
    wallpaperImageUrl: null,
  });
}

/**
 * Clears chat history strictly for the current user (sets clearedAt timestamp in users/{uid}/chatPrefs/{chatId})
 * without deleting shared messages for the other participant.
 */
export async function clearChatForUser(
  uid: string,
  chatId: string,
  current: Partial<UserChatPrefs> | undefined,
): Promise<void> {
  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    chatId,
    pinned: current?.pinned ?? false,
    archived: current?.archived ?? false,
    muted: current?.muted ?? false,
    clearedAt: now,
    updatedAt: now,
  };
  if (current?.wallpaperType !== undefined) payload.wallpaperType = current.wallpaperType;
  if (current?.wallpaperColor !== undefined) payload.wallpaperColor = current.wallpaperColor;
  if (current?.wallpaperImageUrl !== undefined) payload.wallpaperImageUrl = current.wallpaperImageUrl;
  if (current?.wallpaperUpdatedAt !== undefined) payload.wallpaperUpdatedAt = current.wallpaperUpdatedAt;

  await setDoc(doc(db, 'users', uid, 'chatPrefs', chatId), payload);
}

/**
 * Submits a write-only user safety report into /reports/{reportId}.
 */
export async function reportUser(params: {
  reporterUid: string;
  reportedUid: string;
  chatId: string | null;
  reason: string;
}): Promise<void> {
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 3 || cleanReason.length > 500) {
    throw new Error('Please enter a report reason (3–500 characters).');
  }
  if (BASE64_DATA_URI_REGEX.test(cleanReason)) {
    throw new Error('Invalid report content.');
  }

  const reportRef = doc(collection(db, 'reports'));
  await setDoc(reportRef, {
    reportId: reportRef.id,
    reporterUid: params.reporterUid,
    reportedUid: params.reportedUid,
    chatId: params.chatId,
    reason: cleanReason,
    createdAt: serverTimestamp(),
  });
}

export function subscribeBlockedUsers(
  uid: string,
  callback: (blockedUids: Set<string>) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', uid, 'blocked'),
    (snap) => {
      const next = new Set<string>();
      snap.docs.forEach((d) => next.add(d.id));
      callback(next);
    },
    () => callback(new Set()),
  );
}

export async function blockUser(uid: string, blockedUid: string): Promise<void> {
  if (uid === blockedUid) return;
  await setDoc(doc(db, 'users', uid, 'blocked', blockedUid), {
    blockedUid,
    createdAt: serverTimestamp(),
  });
}

export async function unblockUser(uid: string, blockedUid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'blocked', blockedUid));
}
