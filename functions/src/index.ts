import { getApps, initializeApp, type App } from 'firebase-admin/app';
import {
  FieldValue,
  Timestamp,
  getFirestore,
  type DocumentReference,
  type Firestore,
} from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';
import { getDatabase, type Database } from 'firebase-admin/database';
import { getStorage } from 'firebase-admin/storage';
import { logger } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onValueWritten } from 'firebase-functions/v2/database';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

function ensureAdminApp(): App {
  return getApps().find((a) => a.name === '[DEFAULT]') ?? initializeApp();
}

function getDb(): Firestore {
  return getFirestore(ensureAdminApp());
}

function getFcm(): Messaging {
  return getMessaging(ensureAdminApp());
}

function getRtdb(): Database {
  return getDatabase(ensureAdminApp());
}

// Enforce App Check in production deployments (set ENFORCE_APP_CHECK=true in cloud env;
// left false in local Emulator Suite so emulator automated tests execute cleanly).
const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

const USERNAME_REGEX = /^[A-Za-z0-9_.]{3,30}$/;
const STALE_FCM_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/mismatched-credential',
]);

export interface ChatData {
  type: 'private' | 'group';
  name?: string | null;
  description?: string | null;
  photoUrl?: string | null;
  members: string[];
  adminIds?: string[];
  lastMessage?: string;
  unreadCounts?: Record<string, number>;
}

export interface MessageData {
  messageId?: string;
  senderId: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'system';
  text?: string | null;
  deleted?: boolean;
  media?: {
    url?: string;
    storagePath?: string;
    fileName?: string;
    mimeType?: string;
    sizeBytes?: number;
  } | null;
}

interface DeviceData {
  token: string;
  platform: 'web' | 'android';
  notificationsEnabled: boolean;
}

interface MultiDevicePresenceData {
  lastSeen?: number;
  connections?: Record<string, { platform?: string; connectedAt?: number }>;
}

export function isStaleTokenErrorCode(code?: string): boolean {
  return Boolean(code && STALE_FCM_ERROR_CODES.has(code));
}

export function buildNotificationBody(message: MessageData): string {
  switch (message.type) {
    case 'text':
      return (message.text ?? '').slice(0, 140) || 'New message';
    case 'image':
      return message.text ? `Photo: ${message.text.slice(0, 120)}` : 'Sent a photo';
    case 'video':
      return message.text ? `Video: ${message.text.slice(0, 120)}` : 'Sent a video';
    case 'audio':
      return 'Sent an audio message';
    case 'document':
      return message.media?.fileName
        ? `Document: ${message.media.fileName}`
        : 'Sent a document';
    case 'system':
      return (message.text ?? 'Chat update').slice(0, 140);
    default:
      return 'New message';
  }
}

export interface EligibleDeviceToken {
  ref: DocumentReference;
  token: string;
  uid: string;
}

/**
 * Resolves all eligible multi-device FCM tokens for a message, enforcing:
 *  - Non-sender chat members only
 *  - Blocked-user exclusion (users/{recipientUid}/blocked/{senderId})
 *  - Per-conversation mute exclusion (users/{recipientUid}/chatPrefs/{chatId}.muted === true)
 *  - Global user notifications toggle (users/{recipientUid}.settings.notificationsEnabled !== false)
 *  - Per-device toggle (users/{recipientUid}/devices/{deviceId}.notificationsEnabled === true)
 */
export async function resolveEligibleRecipientTokens(
  chatId: string,
  chat: ChatData,
  senderId: string,
): Promise<EligibleDeviceToken[]> {
  const firestore = getDb();
  const recipients = (chat.members ?? []).filter((uid) => uid !== senderId);
  if (recipients.length === 0) return [];

  const tokenRecords: EligibleDeviceToken[] = [];

  await Promise.all(
    recipients.map(async (recipientUid) => {
      const [blockedSnap, chatPrefSnap, recipientSnap] = await Promise.all([
        firestore.doc(`users/${recipientUid}/blocked/${senderId}`).get(),
        firestore.doc(`users/${recipientUid}/chatPrefs/${chatId}`).get(),
        firestore.doc(`users/${recipientUid}`).get(),
      ]);

      // 1. Respect block list
      if (blockedSnap.exists) return;

      // 2. Respect muted conversation preference
      if (chatPrefSnap.exists && chatPrefSnap.data()?.muted === true) {
        return;
      }

      // 3. Respect global user notification setting
      const globalEnabled = recipientSnap.data()?.settings?.notificationsEnabled ?? true;
      if (!globalEnabled) return;

      // 4. Collect all active device tokens (supports multiple Web & Android devices)
      const devicesSnap = await firestore
        .collection(`users/${recipientUid}/devices`)
        .where('notificationsEnabled', '==', true)
        .get();

      devicesSnap.forEach((deviceDoc) => {
        const device = deviceDoc.data() as DeviceData;
        if (typeof device.token === 'string' && device.token.length >= 10) {
          tokenRecords.push({
            ref: deviceDoc.ref,
            token: device.token,
            uid: recipientUid,
          });
        }
      });
    }),
  );

  return tokenRecords;
}

/**
 * Removes invalid, unregistered, or credential-mismatched FCM device token docs in batches.
 */
export async function pruneInvalidDeviceTokens(
  tokenRecords: EligibleDeviceToken[],
  responses: Array<{ success: boolean; error?: { code?: string } }>,
): Promise<number> {
  const staleRefs: DocumentReference[] = [];
  responses.forEach((result, idx) => {
    if (!result.success && isStaleTokenErrorCode(result.error?.code)) {
      const record = tokenRecords[idx];
      if (record) staleRefs.push(record.ref);
    }
  });

  if (staleRefs.length === 0) return 0;

  const batch = getDb().batch();
  staleRefs.forEach((ref) => batch.delete(ref));
  await batch.commit();
  return staleRefs.length;
}

// ============================================================================
// 1. FCM PUSH NOTIFICATIONS ON NEW MESSAGE (Multi-Device, Mute-Aware, Auto-Prune)
// ============================================================================
export const onMessageCreated = onDocumentCreated(
  {
    document: 'chats/{chatId}/messages/{messageId}',
    region: 'asia-south1',
  },
  async (event) => {
    const snap = event.data;
    if (!snap) return;

    const { chatId, messageId } = event.params;
    const message = snap.data() as MessageData;
    if (message.deleted || message.type === 'system') return;

    const firestore = getDb();
    const messaging = getFcm();
    const chatSnap = await firestore.doc(`chats/${chatId}`).get();
    if (!chatSnap.exists) {
      logger.warn('Chat document missing for message notification', { chatId, messageId });
      return;
    }

    const chat = chatSnap.data() as ChatData;
    if (!Array.isArray(chat.members) || !chat.members.includes(message.senderId)) {
      logger.warn('Ignoring notification for non-member sender', {
        chatId,
        messageId,
        senderId: message.senderId,
      });
      return;
    }

    const tokenRecords = await resolveEligibleRecipientTokens(chatId, chat, message.senderId);
    if (tokenRecords.length === 0) {
      logger.info('No eligible unmuted FCM tokens for message', { chatId, messageId });
      return;
    }

    const senderSnap = await firestore.doc(`users/${message.senderId}`).get();
    const senderName = (senderSnap.data()?.displayName as string | undefined) ?? 'NEXORA User';

    const title =
      chat.type === 'group' && chat.name ? `${senderName} in ${chat.name}` : senderName;
    const body = buildNotificationBody(message);
    const webLink = `/#/messages/${chatId}`;

    // Send in FCM multicast batches of up to 500 tokens
    let totalPruned = 0;
    for (let offset = 0; offset < tokenRecords.length; offset += 500) {
      const chunk = tokenRecords.slice(offset, offset + 500);
      const response = await messaging.sendEachForMulticast({
        tokens: chunk.map((item) => item.token),
        notification: { title, body },
        data: {
          chatId,
          messageId,
          senderId: message.senderId,
          chatType: chat.type,
          messageType: message.type,
          title,
          body,
          clickAction: webLink,
        },
        android: {
          priority: 'high',
          notification: {
            channelId: 'nexora_messages',
            tag: chatId,
            clickAction: 'NEXORA_OPEN_CHAT',
          },
        },
        webpush: {
          headers: {
            Urgency: 'high',
          },
          fcmOptions: {
            link: webLink,
          },
        },
      });

      totalPruned += await pruneInvalidDeviceTokens(chunk, response.responses);
    }

    if (totalPruned > 0) {
      logger.info('Removed invalid or expired FCM device tokens', { chatId, count: totalPruned });
    }
  },
);

// ============================================================================
// 2. MULTI-DEVICE PRESENCE MIRROR (RTDB /presence/{uid} -> Firestore users/{uid})
// ============================================================================
export const onPresenceChanged = onValueWritten(
  {
    ref: '/presence/{uid}',
    instance: 'nexora-messaging-app-default-rtdb',
    region: 'asia-southeast1',
  },
  async (event) => {
    const uid = event.params.uid;
    const afterVal = event.data.after.val() as MultiDevicePresenceData | null;

    const userRef = getDb().doc(`users/${uid}`);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return;

    const connectionCount = afterVal?.connections ? Object.keys(afterVal.connections).length : 0;
    const isOnline = connectionCount > 0;
    const lastSeenMillis =
      typeof afterVal?.lastSeen === 'number' ? afterVal.lastSeen : Date.now();

    await userRef.update({
      isOnline,
      lastSeen: Timestamp.fromMillis(lastSeenMillis),
      updatedAt: FieldValue.serverTimestamp(),
    });
  },
);

// ============================================================================
// 3. USER DELETION HYGIENE (Cleanup RTDB Presence, Username Reservation & Subcollections)
// ============================================================================
export const onUserDeleted = onDocumentDeleted(
  {
    document: 'users/{uid}',
    region: 'asia-south1',
  },
  async (event) => {
    const uid = event.params.uid;
    const deletedProfile = event.data?.data();
    const firestore = getDb();

    await getRtdb().ref(`/presence/${uid}`).remove();

    const usernameLower = deletedProfile?.usernameLower;
    if (typeof usernameLower === 'string' && usernameLower.length > 0) {
      const unameRef = firestore.doc(`usernames/${usernameLower}`);
      const unameSnap = await unameRef.get();
      if (unameSnap.exists && unameSnap.data()?.uid === uid) {
        await unameRef.delete();
      }
    }

    for (const sub of ['devices', 'chatPrefs', 'blocked']) {
      const subSnap = await firestore.collection(`users/${uid}/${sub}`).get();
      if (!subSnap.empty) {
        const batch = firestore.batch();
        subSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    logger.info('Cleaned up RTDB presence and private subcollections for deleted user', { uid });
  },
);

// ============================================================================
// 4. TRUSTED CALLABLE: SERVER-SIDE GROUP MEMBERSHIP & ADMIN VALIDATION
// ============================================================================
type GroupActionType =
  | 'addMembers'
  | 'removeMember'
  | 'promoteAdmin'
  | 'demoteAdmin'
  | 'leaveGroup';

interface ManageGroupPayload {
  chatId?: string;
  action?: GroupActionType;
  targetUids?: string[];
  targetUid?: string;
}

export const manageGroupAction = onCall<ManageGroupPayload>(
  {
    region: 'asia-south1',
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const callerUid = request.auth?.uid;
    if (!callerUid) {
      throw new HttpsError('unauthenticated', 'Authentication is required.');
    }

    const { chatId, action, targetUid, targetUids } = request.data ?? {};
    if (!chatId || typeof chatId !== 'string' || !action) {
      throw new HttpsError('invalid-argument', 'chatId and action are required.');
    }

    const firestore = getDb();
    const chatRef = firestore.doc(`chats/${chatId}`);

    const result = await firestore.runTransaction(async (tx) => {
      const chatSnap = await tx.get(chatRef);
      if (!chatSnap.exists) {
        throw new HttpsError('not-found', 'Group conversation not found.');
      }

      const chat = chatSnap.data() as ChatData;
      if (chat.type !== 'group') {
        throw new HttpsError('failed-precondition', 'Operation is only valid for group chats.');
      }

      const members = Array.isArray(chat.members) ? [...chat.members] : [];
      const admins = Array.isArray(chat.adminIds) ? [...chat.adminIds] : [];

      if (!members.includes(callerUid)) {
        throw new HttpsError('permission-denied', 'You are not a member of this group.');
      }

      const callerIsAdmin = admins.includes(callerUid);
      let nextMembers = [...members];
      let nextAdmins = [...admins];
      const nextUnread = { ...(chat.unreadCounts ?? {}) };
      let systemText = '';

      if (action === 'leaveGroup') {
        nextMembers = members.filter((u) => u !== callerUid);
        nextAdmins = admins.filter((u) => u !== callerUid);
        if (nextMembers.length > 0 && nextAdmins.length === 0) {
          nextAdmins = [nextMembers[0]];
        }
        systemText = 'A member left the group.';
      } else {
        if (!callerIsAdmin) {
          throw new HttpsError('permission-denied', 'Only group admins can manage members or roles.');
        }

        if (action === 'addMembers') {
          const incoming = Array.isArray(targetUids)
            ? targetUids.filter((u): u is string => typeof u === 'string' && u.length > 0)
            : [];
          if (incoming.length === 0) {
            throw new HttpsError('invalid-argument', 'Provide at least one targetUid to add.');
          }
          if (members.length + incoming.length > 256) {
            throw new HttpsError('failed-precondition', 'Group cannot exceed 256 members.');
          }
          // Server-side existence validation: verify each target UID has a real user profile
          for (const uid of incoming) {
            const userSnap = await tx.get(firestore.doc(`users/${uid}`));
            if (!userSnap.exists) {
              throw new HttpsError('not-found', `User ${uid} does not exist.`);
            }
          }
          nextMembers = Array.from(new Set([...members, ...incoming]));
          for (const uid of incoming) {
            if (typeof nextUnread[uid] !== 'number') nextUnread[uid] = 0;
          }
          systemText = `Added ${incoming.length} member(s) to the group.`;
        } else if (action === 'removeMember') {
          if (!targetUid || !members.includes(targetUid)) {
            throw new HttpsError('not-found', 'Target member is not in this group.');
          }
          nextMembers = members.filter((u) => u !== targetUid);
          nextAdmins = admins.filter((u) => u !== targetUid);
          if (nextMembers.length === 0 || nextAdmins.length === 0) {
            throw new HttpsError('failed-precondition', 'Group must retain at least one admin.');
          }
          systemText = 'A member was removed by an admin.';
        } else if (action === 'promoteAdmin') {
          if (!targetUid || !members.includes(targetUid)) {
            throw new HttpsError('not-found', 'Target user must already be a group member.');
          }
          nextAdmins = Array.from(new Set([...admins, targetUid]));
          systemText = 'A member was promoted to group admin.';
        } else if (action === 'demoteAdmin') {
          if (!targetUid || !admins.includes(targetUid)) {
            throw new HttpsError('not-found', 'Target user is not currently an admin.');
          }
          nextAdmins = admins.filter((u) => u !== targetUid);
          if (nextAdmins.length === 0) {
            throw new HttpsError('failed-precondition', 'At least one admin must remain.');
          }
          systemText = 'Admin permissions were updated.';
        } else {
          throw new HttpsError('invalid-argument', `Unsupported group action: ${String(action)}`);
        }
      }

      const now = FieldValue.serverTimestamp();
      tx.update(chatRef, {
        members: nextMembers,
        adminIds: nextAdmins,
        unreadCounts: nextUnread,
        updatedAt: now,
      });

      const sysMsgRef = chatRef.collection('messages').doc();
      tx.set(sysMsgRef, {
        messageId: sysMsgRef.id,
        senderId: callerUid,
        text: systemText,
        type: 'system',
        media: null,
        createdAt: now,
        editedAt: null,
        replyTo: null,
        deleted: false,
      });

      return { members: nextMembers, adminIds: nextAdmins };
    });

    // Mirror authoritative group membership into RTDB for typing security rules
    const rtdbMap: Record<string, true> = {};
    result.members.forEach((uid) => {
      rtdbMap[uid] = true;
    });
    if (result.members.length > 0) {
      await getRtdb().ref(`chatMembers/${chatId}`).set(rtdbMap);
    } else {
      await getRtdb().ref(`chatMembers/${chatId}`).remove();
    }

    return { ok: true, ...result };
  },
);

// ============================================================================
// 5. TRUSTED CALLABLE: AUTHORIZED MESSAGE DELETION (+ STORAGE CLEANUP)
// ============================================================================
export const deleteMessageSecure = onCall<{ chatId?: string; messageId?: string }>(
  {
    region: 'asia-south1',
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const callerUid = request.auth?.uid;
    if (!callerUid) {
      throw new HttpsError('unauthenticated', 'Authentication is required.');
    }

    const { chatId, messageId } = request.data ?? {};
    if (!chatId || !messageId) {
      throw new HttpsError('invalid-argument', 'chatId and messageId are required.');
    }

    const firestore = getDb();
    const chatRef = firestore.doc(`chats/${chatId}`);
    const msgRef = chatRef.collection('messages').doc(messageId);

    const [chatSnap, msgSnap] = await Promise.all([chatRef.get(), msgRef.get()]);
    if (!chatSnap.exists || !msgSnap.exists) {
      throw new HttpsError('not-found', 'Chat or message not found.');
    }

    const chat = chatSnap.data() as ChatData;
    const message = msgSnap.data() as MessageData;

    if (!chat.members.includes(callerUid)) {
      throw new HttpsError('permission-denied', 'You are not a member of this conversation.');
    }

    const isSender = message.senderId === callerUid;
    const isGroupAdmin = chat.type === 'group' && (chat.adminIds ?? []).includes(callerUid);

    if (!isSender && !isGroupAdmin) {
      throw new HttpsError(
        'permission-denied',
        'Only the original sender or a group admin can delete this message.',
      );
    }

    const now = FieldValue.serverTimestamp();
    await msgRef.update({
      deleted: true,
      text: '',
      media: null,
      editedAt: now,
    });

    // If this was the newest message, refresh chat preview safely
    const latestSnap = await chatRef
      .collection('messages')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();
    if (!latestSnap.empty && latestSnap.docs[0].id === messageId) {
      await chatRef.update({
        lastMessage: 'Message deleted',
        updatedAt: now,
      });
    }

    // Best-effort cleanup of linked Storage binary (never fails soft-delete if absent)
    const storagePath = message.media?.storagePath;
    if (storagePath && storagePath.startsWith(`chats/${chatId}/`)) {
      try {
        await getStorage(ensureAdminApp()).bucket().file(storagePath).delete({ ignoreNotFound: true });
      } catch (err) {
        logger.warn('Storage attachment cleanup skipped', { storagePath, err });
      }
    }

    return { ok: true, messageId };
  },
);

// ============================================================================
// 6. TRUSTED CALLABLE: ATOMIC UNIQUE USERNAME RESERVATION / SWAP
// ============================================================================
export const reserveUsernameSecure = onCall<{ username?: string }>(
  {
    region: 'asia-south1',
    enforceAppCheck: ENFORCE_APP_CHECK,
  },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication is required.');
    }

    const rawUsername = (request.data?.username ?? '').trim();
    if (!USERNAME_REGEX.test(rawUsername)) {
      throw new HttpsError(
        'invalid-argument',
        'Username must be 3-30 characters using letters, numbers, underscores, or dots.',
      );
    }
    const nextLower = rawUsername.toLowerCase();

    const firestore = getDb();
    await firestore.runTransaction(async (tx) => {
      const userRef = firestore.doc(`users/${uid}`);
      const nextRef = firestore.doc(`usernames/${nextLower}`);
      const [userSnap, nextSnap] = await Promise.all([tx.get(userRef), tx.get(nextRef)]);

      if (!userSnap.exists) {
        throw new HttpsError('not-found', 'User profile not found.');
      }

      if (nextSnap.exists && nextSnap.data()?.uid !== uid) {
        throw new HttpsError('already-exists', 'That username is already taken.');
      }

      const prevLower = userSnap.data()?.usernameLower as string | undefined;
      const now = FieldValue.serverTimestamp();

      if (prevLower && prevLower !== nextLower) {
        tx.delete(firestore.doc(`usernames/${prevLower}`));
      }

      tx.set(nextRef, {
        uid,
        username: rawUsername,
        usernameLower: nextLower,
        createdAt: now,
      });
      tx.update(userRef, {
        username: rawUsername,
        usernameLower: nextLower,
        updatedAt: now,
      });
    });

    return { ok: true, username: rawUsername, usernameLower: nextLower };
  },
);
