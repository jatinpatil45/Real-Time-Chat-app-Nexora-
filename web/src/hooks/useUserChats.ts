import { useEffect, useMemo, useRef, useState } from 'react';
import type { Unsubscribe } from 'firebase/firestore';
import { subscribeUserChats, subscribeUserProfile } from '../firebase/chatService';
import type { ChatDocument, UserProfile } from '../firebase/types';

export function useUserChats(uid: string | undefined) {
  const [chats, setChats] = useState<ChatDocument[]>([]);
  const [peersByUid, setPeersByUid] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState(Boolean(uid));
  const [error, setError] = useState<string | null>(null);
  const peerUnsubsRef = useRef<Map<string, Unsubscribe>>(new Map());

  useEffect(() => {
    if (!uid) {
      setChats([]);
      setPeersByUid({});
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = subscribeUserChats(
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

    return () => {
      unsubscribe();
      peerUnsubsRef.current.forEach((unsub) => unsub());
      peerUnsubsRef.current.clear();
    };
  }, [uid]);

  // Keep peer profiles subscribed in real time for all active chat members
  useEffect(() => {
    if (!uid) return;
    const neededUids = new Set<string>();
    for (const chat of chats) {
      for (const memberUid of chat.members) {
        if (memberUid !== uid) {
          neededUids.add(memberUid);
        }
      }
    }

    // Subscribe to newly discovered peers
    neededUids.forEach((peerUid) => {
      if (peerUnsubsRef.current.has(peerUid)) return;
      const unsub = subscribeUserProfile(peerUid, (profile) => {
        if (!profile) return;
        setPeersByUid((prev) => ({ ...prev, [peerUid]: profile }));
      });
      peerUnsubsRef.current.set(peerUid, unsub);
    });
  }, [chats, uid]);

  const totalUnread = useMemo(() => {
    if (!uid) return 0;
    return chats.reduce((sum, chat) => sum + (chat.unreadCounts?.[uid] ?? 0), 0);
  }, [chats, uid]);

  return { chats, peersByUid, totalUnread, loading, error };
}
