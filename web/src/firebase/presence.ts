import {
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type DatabaseReference,
  type Unsubscribe,
} from 'firebase/database';
import { rtdb } from './config';
import type {
  ComputedPresence,
  PlatformType,
  TypingIndicatorNode,
  UserPresenceRecord,
} from './types';

export function computePresence(record: UserPresenceRecord | null | undefined): ComputedPresence {
  const connections = record?.connections ?? {};
  const activeDeviceCount = Object.keys(connections).length;
  return {
    isOnline: activeDeviceCount > 0,
    activeDeviceCount,
    lastSeen: typeof record?.lastSeen === 'number' ? record.lastSeen : null,
  };
}

/**
 * Tracks live multi-device presence in Firebase Realtime Database (/presence/{uid}).
 * A user is online iff at least one device connection exists under /presence/{uid}/connections.
 * Uses server-side onDisconnect() so abrupt browser/network drops automatically remove ONLY
 * this device's connection while keeping other active devices (e.g., Android) online.
 */
export function startMultiDevicePresence(
  uid: string,
  platform: PlatformType = 'web',
): () => Promise<void> {
  const connectedRef = ref(rtdb, '.info/connected');
  const connectionsRef = ref(rtdb, `presence/${uid}/connections`);
  const lastSeenRef = ref(rtdb, `presence/${uid}/lastSeen`);

  let activeConnRef: DatabaseReference | null = null;
  let disposed = false;

  const unsubscribe: Unsubscribe = onValue(connectedRef, async (snapshot) => {
    if (disposed || snapshot.val() !== true) {
      return;
    }

    try {
      const connRef = push(connectionsRef);
      activeConnRef = connRef;

      await onDisconnect(connRef).remove();
      await onDisconnect(lastSeenRef).set(serverTimestamp());

      await set(connRef, {
        platform,
        connectedAt: serverTimestamp(),
      });
      await set(lastSeenRef, serverTimestamp());
    } catch {
      // Presence errors should not crash UI
    }
  });

  return async () => {
    disposed = true;
    unsubscribe();
    try {
      if (activeConnRef) {
        await remove(activeConnRef);
        activeConnRef = null;
      }
      await set(lastSeenRef, serverTimestamp());
    } catch {
      // Ignore disconnect cleanup errors when already offline
    }
  };
}

/**
 * Subscribes to a user's multi-device presence node in Realtime Database.
 */
export function subscribeToUserPresence(
  uid: string,
  callback: (presence: ComputedPresence) => void,
): Unsubscribe {
  return onValue(
    ref(rtdb, `presence/${uid}`),
    (snap) => {
      callback(computePresence((snap.val() as UserPresenceRecord | null) ?? null));
    },
    () => callback({ isOnline: false, activeDeviceCount: 0, lastSeen: null }),
  );
}

/**
 * Mirrors Firestore chat membership into /chatMembers/{chatId} so RTDB typing
 * security rules strictly enforce membership without requiring Cloud Functions.
 */
export async function syncChatMembersInRtdb(
  chatId: string,
  members: string[],
): Promise<void> {
  const payload: Record<string, true> = {};
  for (const uid of members) {
    payload[uid] = true;
  }
  try {
    await set(ref(rtdb, `chatMembers/${chatId}`), payload);
  } catch {
    // Non-fatal if another member already synced or offline
  }
}

export async function removeChatMemberInRtdb(chatId: string, uid: string): Promise<void> {
  try {
    await remove(ref(rtdb, `chatMembers/${chatId}/${uid}`));
  } catch {
    // Non-fatal
  }
}

export async function addChatMembersInRtdb(chatId: string, uids: string[]): Promise<void> {
  const patch: Record<string, true> = {};
  for (const uid of uids) {
    patch[uid] = true;
  }
  try {
    await update(ref(rtdb, `chatMembers/${chatId}`), patch);
  } catch {
    // Non-fatal
  }
}

/**
 * Sets or clears a user's typing indicator in /typing/{chatId}/{uid} with
 * server-side onDisconnect().remove() cleanup.
 */
export async function setTypingStatus(
  chatId: string,
  uid: string,
  displayName: string,
  isTyping: boolean,
): Promise<void> {
  const typingRef = ref(rtdb, `typing/${chatId}/${uid}`);
  try {
    if (isTyping) {
      await onDisconnect(typingRef).remove();
      await set(typingRef, {
        isTyping: true,
        displayName: displayName.slice(0, 80),
        updatedAt: serverTimestamp(),
      });
    } else {
      await remove(typingRef);
    }
  } catch {
    // Non-fatal if chatMembers is still propagating
  }
}

/**
 * Subscribes to active typing indicators in /typing/{chatId}, filtering out
 * the current user and stale records older than 12 seconds.
 */
export function subscribeToTyping(
  chatId: string,
  excludeUid: string,
  callback: (typingNames: string[]) => void,
): Unsubscribe {
  return onValue(
    ref(rtdb, `typing/${chatId}`),
    (snap) => {
      const val = (snap.val() as Record<string, TypingIndicatorNode> | null) ?? {};
      const now = Date.now();
      const activeNames: string[] = [];
      for (const [uid, node] of Object.entries(val)) {
        if (uid === excludeUid) continue;
        if (node?.isTyping && now - (node.updatedAt || now) < 15_000) {
          activeNames.push(node.displayName || 'Someone');
        }
      }
      callback(activeNames);
    },
    () => callback([]),
  );
}
