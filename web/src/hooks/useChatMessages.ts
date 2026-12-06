import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  loadOlderMessages,
  MESSAGE_PAGE_SIZE,
  subscribeLatestMessages,
} from '../firebase/chatService';
import type { ChatMessage } from '../firebase/types';

export function useChatMessages(chatId: string | null) {
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [olderMessages, setOlderMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(Boolean(chatId));
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const liveOldestCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const paginatedCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const hasPaginatedRef = useRef(false);

  useEffect(() => {
    setLiveMessages([]);
    setOlderMessages([]);
    setHasMore(false);
    setError(null);
    liveOldestCursorRef.current = null;
    paginatedCursorRef.current = null;
    hasPaginatedRef.current = false;

    if (!chatId) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    const unsub = subscribeLatestMessages(
      chatId,
      MESSAGE_PAGE_SIZE,
      (page) => {
        setLiveMessages(page.messages);
        liveOldestCursorRef.current = page.oldestDoc;
        if (!hasPaginatedRef.current) {
          setHasMore(page.hasMore);
        }
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );

    return () => unsub();
  }, [chatId]);

  const loadOlder = useCallback(async () => {
    if (!chatId || loadingOlder) return;
    const cursor = paginatedCursorRef.current ?? liveOldestCursorRef.current;
    if (!cursor) {
      setHasMore(false);
      return;
    }

    setLoadingOlder(true);
    setError(null);
    try {
      const page = await loadOlderMessages(chatId, cursor, MESSAGE_PAGE_SIZE);
      hasPaginatedRef.current = true;
      if (page.oldestDoc) {
        paginatedCursorRef.current = page.oldestDoc;
      }
      setOlderMessages((prev) => [...page.messages, ...prev]);
      setHasMore(page.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load older messages.');
    } finally {
      setLoadingOlder(false);
    }
  }, [chatId, loadingOlder]);

  // Merge paginated older history + live newest page cleanly with deduplication
  const messages = useMemo(() => {
    const byId = new Map<string, ChatMessage>();
    for (const msg of olderMessages) {
      byId.set(msg.messageId, msg);
    }
    for (const msg of liveMessages) {
      byId.set(msg.messageId, msg);
    }
    return Array.from(byId.values());
  }, [olderMessages, liveMessages]);

  return { messages, loading, loadingOlder, hasMore, loadOlder, error };
}
