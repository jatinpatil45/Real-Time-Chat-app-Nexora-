import { useEffect, useMemo, useRef, useState } from 'react';
import type { Unsubscribe } from 'firebase/firestore';
import {
  markChatDelivered,
  subscribeBlockedUsers,
  subscribeUserChatPrefs,
  subscribeUserChats,
  subscribeUserProfile,
} from '../firebase/chatService';
import { timestampToMillis } from '../firebase/formatTime';
import { subscribeToUserPresence } from '../firebase/presence';
import type {
  ChatDocument,
  ComputedPresence,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

export function useUserChats(uid: string | undefined) {
  const [chats, setChats] = useState<ChatDocument[]>([]);
  const [peersByUid, setPeersByUid] = useState<Record<string, UserProfile>>({});
  const [presenceByUid, setPresenceByUid] = useState<Record<string, ComputedPresence>>({});
  const [chatPrefsById, setChatPrefsById] = useState<Record<string, UserChatPrefs>>({});
  const [blockedUids, setBlockedUids] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(Boolean(uid));
  const [error, setError] = useState<string | null>(null);

  const peerUnsubsRef = useRef<Map<string, Unsubscribe>>(new Map());
  const presenceUnsubsRef = useRef<Map<string, Unsubscribe>>(new Map());
  const deliveredMarkerRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (!uid) {
      setChats([]);
      setPeersByUid({});
      setPresenceByUid({});
      setChatPrefsById({});
      setBlockedUids(new Set());
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError(null);

    const unsubChats = subscribeUserChats(
      uid,
      (nextChats) => {
        setChats(nextChats);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
    const unsubPrefs = subscribeUserChatPrefs(uid, setChatPrefsById);
    const unsubBlocked = subscribeBlockedUsers(uid, setBlockedUids);

    return () => {
      unsubChats();
      unsubPrefs();
      unsubBlocked();
      peerUnsubsRef.current.forEach((unsub) => unsub());
      peerUnsubsRef.current.clear();
      presenceUnsubsRef.current.forEach((unsub) => unsub());
      presenceUnsubsRef.current.clear();
      deliveredMarkerRef.current.clear();
    };
  }, [uid]);

  // Subscribe to peer Firestore profiles + RTDB multi-device presence, and acknowledge delivery cursors
  useEffect(() => {
    if (!uid) return;
    const neededUids = new Set<string>();

    for (const chat of chats) {
      for (const memberUid of chat.members) {
        if (memberUid !== uid) {
          neededUids.add(memberUid);
        }
      }

      // O(1) Delivery receipt cursor: acknowledge incoming messages once per chat
      const lastMsgMs = timestampToMillis(chat.lastMessageAt);
      const deliveredMs = timestampToMillis(chat.deliveredCursors?.[uid]);
      const prevAck = deliveredMarkerRef.current.get(chat.chatId) ?? 0;
      if (
        lastMsgMs &&
        chat.lastMessageSenderId &&
        chat.lastMessageSenderId !== uid &&
        (!deliveredMs || deliveredMs < lastMsgMs) &&
        prevAck < lastMsgMs
      ) {
        deliveredMarkerRef.current.set(chat.chatId, lastMsgMs);
        void markChatDelivered(chat.chatId, uid).catch(() => {});
      }
    }

    neededUids.forEach((peerUid) => {
      if (!peerUnsubsRef.current.has(peerUid)) {
        peerUnsubsRef.current.set(
          peerUid,
          subscribeUserProfile(peerUid, (profile) => {
            if (!profile) return;
            setPeersByUid((prev) => ({ ...prev, [peerUid]: profile }));
          }),
        );
      }
      if (!presenceUnsubsRef.current.has(peerUid)) {
        presenceUnsubsRef.current.set(
          peerUid,
          subscribeToUserPresence(peerUid, (presence) => {
            setPresenceByUid((prev) => ({ ...prev, [peerUid]: presence }));
          }),
        );
      }
    });
  }, [chats, uid]);

  // Sort pinned chats strictly above unpinned chats (preserving recent order within each bucket)
  const sortedChats = useMemo(() => {
    return [...chats].sort((a, b) => {
      const aPinned = chatPrefsById[a.chatId]?.pinned ? 1 : 0;
      const bPinned = chatPrefsById[b.chatId]?.pinned ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aTime = timestampToMillis(a.updatedAt) ?? 0;
      const bTime = timestampToMillis(b.updatedAt) ?? 0;
      return bTime - aTime;
    });
  }, [chats, chatPrefsById]);

  const totalUnread = useMemo(() => {
    if (!uid) return 0;
    return chats.reduce((sum, chat) => {
      const prefs = chatPrefsById[chat.chatId];
      if (prefs?.archived || prefs?.muted) return sum;
      return sum + (chat.unreadCounts?.[uid] ?? 0);
    }, 0);
  }, [chats, chatPrefsById, uid]);

  return {
    chats: sortedChats,
    peersByUid,
    presenceByUid,
    chatPrefsById,
    blockedUids,
    totalUnread,
    loading,
    error,
  };
}
