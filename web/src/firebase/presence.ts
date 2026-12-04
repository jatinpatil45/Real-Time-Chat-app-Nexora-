import {
  onDisconnect,
  onValue,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import { rtdb } from './config';
import type { PlatformType, TypingIndicatorNode, UserPresenceNode } from './types';

/**
 * Tracks live multi-device online/offline presence in Realtime Database (/status/{uid})
 * using server-side onDisconnect() hooks.
 */
export function startPresenceTracking(
  uid: string,
  platform: PlatformType = 'web',
): Unsubscribe {
  const connectedRef = ref(rtdb, '.info/connected');
  const statusRef = ref(rtdb, `status/${uid}`);
  const connectionsRef = ref(rtdb, `status/${uid}/connections`);

  return onValue(connectedRef, async (snapshot) => {
    if (snapshot.val() !== true) {
      return;
    }

    const connRef = push(connectionsRef);

    await set(statusRef, {
      state: 'online',
      lastChanged: serverTimestamp(),
      platform,
    });
    await set(connRef, true);

    await onDisconnect(connRef).remove();
    await onDisconnect(statusRef).update({
      state: 'offline',
      lastChanged: serverTimestamp(),
      platform,
    });
  });
}

/**
 * Mirrors chat participants to /chatMembers/{chatId} so RTDB typing rules
 * can strictly enforce chat membership without requiring Cloud Functions.
 */
export async function registerChatMembersInRtdb(
  chatId: string,
  participantIds: string[],
): Promise<void> {
  const payload: Record<string, true> = {};
  for (const uid of participantIds) {
    payload[uid] = true;
  }
  await set(ref(rtdb, `chatMembers/${chatId}`), payload);
}

/**
 * Sets or clears a user's typing indicator in /typing/{chatId}/{uid} with
 * automatic onDisconnect() cleanup if the client drops unexpectedly.
 */
export async function setTypingStatus(
  chatId: string,
  uid: string,
  isTyping: boolean,
): Promise<void> {
  const typingRef = ref(rtdb, `typing/${chatId}/${uid}`);

  if (isTyping) {
    await set(typingRef, {
      isTyping: true,
      updatedAt: serverTimestamp(),
    });
    await onDisconnect(typingRef).remove();
  } else {
    await remove(typingRef);
  }
}

export function subscribeToUserPresence(
  uid: string,
  callback: (status: UserPresenceNode | null) => void,
): Unsubscribe {
  return onValue(ref(rtdb, `status/${uid}`), (snap) => {
    callback((snap.val() as UserPresenceNode | null) ?? null);
  });
}

export function subscribeToTyping(
  chatId: string,
  callback: (typingUsers: Record<string, TypingIndicatorNode>) => void,
): Unsubscribe {
  return onValue(ref(rtdb, `typing/${chatId}`), (snap) => {
    callback((snap.val() as Record<string, TypingIndicatorNode> | null) ?? {});
  });
}

export async function markUserOfflineExplicitly(
  uid: string,
  platform: PlatformType = 'web',
): Promise<void> {
  await update(ref(rtdb, `status/${uid}`), {
    state: 'offline',
    lastChanged: serverTimestamp(),
    platform,
  });
}
