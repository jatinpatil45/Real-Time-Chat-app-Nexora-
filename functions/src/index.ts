import * as admin from 'firebase-admin';
import { logger } from 'firebase-functions/v2';
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore';
import { onValueWritten } from 'firebase-functions/v2/database';

admin.initializeApp();

const firestore = admin.firestore();
const messaging = admin.messaging();
const rtdb = admin.database();

interface ChatData {
  type: 'direct' | 'group';
  name?: string | null;
  participantIds: string[];
}

interface MessageData {
  chatId: string;
  senderId: string;
  type: 'text' | 'image' | 'video' | 'audio' | 'document' | 'system';
  text?: string | null;
  media?: {
    fileName?: string;
  } | null;
}

interface DeviceData {
  token: string;
  platform: 'web' | 'android';
  notificationsEnabled: boolean;
}

interface PresenceData {
  state?: 'online' | 'offline';
  lastChanged?: number;
}

function buildNotificationBody(message: MessageData): string {
  switch (message.type) {
    case 'text':
      return (message.text ?? '').slice(0, 140) || 'New message';
    case 'image':
      return message.text ? `Photo: ${message.text.slice(0, 120)}` : 'Sent a photo';
    case 'video':
      return message.text ? `Video: ${message.text.slice(0, 120)}` : 'Sent a video';
    case 'audio':
      return 'Sent a voice message';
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

/**
 * Sends FCM push notifications to all non-sender participants (Web & Android)
 * whenever a new message is created in chats/{chatId}/messages/{messageId}.
 *
 * NOTE: Runs locally in the Firebase Emulator Suite for free.
 * Deploying Cloud Functions to Firebase Cloud requires upgrading to the Blaze plan.
 */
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

    const chatSnap = await firestore.doc(`chats/${chatId}`).get();
    if (!chatSnap.exists) {
      logger.warn('Chat document missing for message notification', { chatId, messageId });
      return;
    }

    const chat = chatSnap.data() as ChatData;
    const recipients = (chat.participantIds ?? []).filter((uid) => uid !== message.senderId);
    if (recipients.length === 0) return;

    const senderSnap = await firestore.doc(`users/${message.senderId}`).get();
    const senderName = (senderSnap.data()?.displayName as string | undefined) ?? 'NEXORA User';

    const title =
      chat.type === 'group' && chat.name ? `${senderName} in ${chat.name}` : senderName;
    const body = buildNotificationBody(message);

    const tokenRecords: Array<{ ref: admin.firestore.DocumentReference; token: string }> = [];

    await Promise.all(
      recipients.map(async (recipientUid) => {
        // Respect recipient's block list
        const blockedSnap = await firestore
          .doc(`users/${recipientUid}/blocked/${message.senderId}`)
          .get();
        if (blockedSnap.exists) return;

        // Respect recipient's global notifications preference
        const recipientSnap = await firestore.doc(`users/${recipientUid}`).get();
        const notificationsEnabled =
          recipientSnap.data()?.settings?.notificationsEnabled ?? true;
        if (!notificationsEnabled) return;

        const devicesSnap = await firestore
          .collection(`users/${recipientUid}/devices`)
          .where('notificationsEnabled', '==', true)
          .get();

        devicesSnap.forEach((deviceDoc) => {
          const device = deviceDoc.data() as DeviceData;
          if (device.token) {
            tokenRecords.push({ ref: deviceDoc.ref, token: device.token });
          }
        });
      }),
    );

    if (tokenRecords.length === 0) {
      logger.info('No eligible FCM tokens for message', { chatId, messageId });
      return;
    }

    const tokens = tokenRecords.map((item) => item.token);
    const response = await messaging.sendEachForMulticast({
      tokens,
      notification: { title, body },
      data: {
        chatId,
        messageId,
        senderId: message.senderId,
        chatType: chat.type,
        messageType: message.type,
        clickAction: `/chats/${chatId}`,
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'nexora_messages',
          tag: chatId,
        },
      },
      webpush: {
        headers: {
          Urgency: 'high',
        },
        fcmOptions: {
          link: `/chats/${chatId}`,
        },
      },
    });

    // Prune stale or unregistered device tokens
    const staleRefs: admin.firestore.DocumentReference[] = [];
    response.responses.forEach((result, idx) => {
      if (!result.success && result.error) {
        const code = result.error.code;
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          staleRefs.push(tokenRecords[idx].ref);
        }
      }
    });

    if (staleRefs.length > 0) {
      await Promise.all(staleRefs.map((ref) => ref.delete()));
      logger.info('Removed stale FCM device tokens', { count: staleRefs.length });
    }
  },
);

/**
 * Mirrors Realtime Database presence (/status/{uid}) into Firestore (users/{uid})
 * so contact lists and chat headers stay synchronized across Web and Android.
 */
export const onPresenceChanged = onValueWritten(
  {
    ref: '/status/{uid}',
    instance: 'nexora-messaging-app-default-rtdb',
    region: 'asia-southeast1',
  },
  async (event) => {
    const uid = event.params.uid;
    const afterVal = event.data.after.val() as PresenceData | null;

    const userRef = firestore.doc(`users/${uid}`);
    const userSnap = await userRef.get();
    if (!userSnap.exists) return;

    const isOnline = afterVal?.state === 'online';
    const lastSeenMillis =
      typeof afterVal?.lastChanged === 'number' ? afterVal.lastChanged : Date.now();

    await userRef.update({
      isOnline,
      lastSeen: admin.firestore.Timestamp.fromMillis(lastSeenMillis),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  },
);

/**
 * Cleans up Realtime Database presence node when a user profile is deleted.
 */
export const onUserDeleted = onDocumentDeleted(
  {
    document: 'users/{uid}',
    region: 'asia-south1',
  },
  async (event) => {
    const uid = event.params.uid;
    await rtdb.ref(`/status/${uid}`).remove();
    logger.info('Cleaned up RTDB status for deleted user', { uid });
  },
);
