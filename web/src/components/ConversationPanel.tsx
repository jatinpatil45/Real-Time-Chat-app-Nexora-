import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileText,
  Flag,
  Image as ImageIcon,
  Info,
  MoreVertical,
  Paperclip,
  Pencil,
  Pin,
  Reply,
  Search,
  Send,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { Avatar, Badge, Button } from '../design-system/components';
import { ChatInfoPanel } from './ChatInfoPanel';
import {
  ChatMediaGallery,
  MediaLightboxModal,
  type MediaGalleryTab,
} from './ChatMediaGallery';
import { ChatWallpaperPanel } from './ChatWallpaperModal';
import { GroupInfoDrawer } from './GroupInfoDrawer';
import {
  blockUser,
  clearChatForUser,
  deleteOwnMessage,
  editTextMessage,
  hasChatActivity,
  markChatAsRead,
  reportUser,
  sendMediaMessage,
  sendTextMessage,
  unblockUser,
  updateChatPrefs,
  validateMessageText,
} from '../firebase/chatService';
import { exportChatTranscript, splitTextWithSafeLinks } from '../firebase/chatMediaService';
import {
  formatFileSize,
  formatLastSeen,
  formatMessageTime,
  timestampToMillis,
} from '../firebase/formatTime';
import {
  setTypingStatus,
  subscribeToTyping,
  syncChatMembersInRtdb,
} from '../firebase/presence';
import { resolveWallpaperAppearance } from '../firebase/wallpapers';
import { useChatMessages } from '../hooks/useChatMessages';
import type {
  ChatDocument,
  ChatMessage,
  ComputedPresence,
  ReplyToSnapshot,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

type ActiveSubView = 'chat' | 'info' | 'wallpaper' | 'media';

interface ConversationPanelProps {
  currentUid: string;
  currentUserName: string;
  chat: ChatDocument;
  isPersistedChat?: boolean;
  peersByUid: Record<string, UserProfile>;
  presenceByUid: Record<string, ComputedPresence>;
  chatPrefs: UserChatPrefs | undefined;
  blockedUids: Set<string>;
  onBackMobile: () => void;
  onLeftGroup: () => void;
}

export const ConversationPanel: React.FC<ConversationPanelProps> = ({
  currentUid,
  currentUserName,
  chat,
  isPersistedChat = true,
  peersByUid,
  presenceByUid,
  chatPrefs,
  blockedUids,
  onBackMobile,
  onLeftGroup,
}) => {
  const { messages, loading, loadingOlder, hasMore, loadOlder, error } = useChatMessages(
    isPersistedChat ? chat.chatId : null,
  );

  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ReplyToSnapshot | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadState, setUploadState] = useState<{ fileName: string; percent: number } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [typingNames, setTypingNames] = useState<string[]>([]);

  // Subviews (strictly read-only navigation; NEVER creates messages or leaks across chats)
  const [activeSubView, setActiveSubView] = useState<ActiveSubView>('chat');
  const [mediaInitialTab, setMediaInitialTab] = useState<MediaGalleryTab>('media');
  const [mediaReturnView, setMediaReturnView] = useState<'chat' | 'info'>('info');
  const [wallpaperReturnView, setWallpaperReturnView] = useState<'chat' | 'info'>('chat');
  const [lightboxMsg, setLightboxMsg] = useState<ChatMessage | null>(null);

  // Header overflow menu + confirmation modal for menu destructive actions
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuConfirm, setMenuConfirm] = useState<null | 'clear' | 'block' | 'report'>(null);
  const [menuReportReason, setMenuReportReason] = useState('');
  const [menuBusy, setMenuBusy] = useState(false);

  // In-conversation search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatchIdx, setSearchMatchIdx] = useState(0);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const savedScrollTopRef = useRef<number | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const isCurrentlyTypingRef = useRef(false);
  const prevLastMsgIdRef = useRef<string | null>(null);

  const isGroup = chat.type === 'group';
  const otherMemberIds = useMemo(
    () => chat.members.filter((m) => m !== currentUid),
    [chat.members, currentUid],
  );
  const peerUid = otherMemberIds[0] ?? '';
  const peer = peersByUid[peerUid] ?? null;
  const peerPresence = presenceByUid[peerUid];
  const isBlockedByMe = !isGroup && Boolean(peerUid) && blockedUids.has(peerUid);

  const headerTitle = isGroup
    ? chat.name || 'Group Chat'
    : peer?.displayName || 'NEXORA User';
  const headerPhotoUrl = isGroup ? chat.photoUrl : peer?.photoUrl;
  const unreadForMe = chat.unreadCounts?.[currentUid] ?? 0;

  // Respect peer's lastSeenVisibility privacy setting
  const peerLastSeenVisibility = peer?.settings?.lastSeenVisibility ?? 'everyone';
  const canShowPeerPresence = !isGroup && !isBlockedByMe && peerLastSeenVisibility !== 'nobody';

  // Filter messages according to per-user clearedAt timestamp
  const clearedAtMs = timestampToMillis(chatPrefs?.clearedAt);
  const visibleMessages = useMemo(() => {
    if (!clearedAtMs) return messages;
    return messages.filter((msg) => {
      const ms = timestampToMillis(msg.createdAt);
      return ms === null || ms > clearedAtMs;
    });
  }, [messages, clearedAtMs]);

  const wallpaperAppearance = useMemo(() => resolveWallpaperAppearance(chatPrefs), [chatPrefs]);

  // Search matches inside visible messages
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [] as string[];
    return visibleMessages
      .filter((m) => {
        if (m.deleted) return false;
        const textHit = m.text.toLowerCase().includes(q);
        const fileHit = m.media?.fileName?.toLowerCase().includes(q) ?? false;
        return textHit || fileHit;
      })
      .map((m) => m.messageId);
  }, [searchQuery, visibleMessages]);

  const onlineMembersCount = useMemo(() => {
    return chat.members.filter((m) => m === currentUid || Boolean(presenceByUid[m]?.isOnline))
      .length;
  }, [chat.members, currentUid, presenceByUid]);

  const headerStatusText = useMemo(() => {
    if (typingNames.length > 0) {
      return typingNames.length === 1
        ? `${typingNames[0]} is typing...`
        : `${typingNames.slice(0, 2).join(', ')} are typing...`;
    }
    if (isGroup) {
      return `${chat.members.length} members · ${onlineMembersCount} online`;
    }
    if (isBlockedByMe) {
      return 'Blocked';
    }
    if (!canShowPeerPresence) {
      return 'Tap for contact info';
    }
    if (peerPresence?.isOnline) {
      return 'Online';
    }
    const fallbackLastSeen = peerPresence?.lastSeen ?? timestampToMillis(peer?.lastSeen);
    return formatLastSeen(fallbackLastSeen);
  }, [
    typingNames,
    isGroup,
    chat.members.length,
    onlineMembersCount,
    isBlockedByMe,
    canShowPeerPresence,
    peerPresence,
    peer?.lastSeen,
  ]);

  // Close three-dot menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  // Reset UI state & subviews cleanly whenever switching chats (prevents profile bleeding into another chat!)
  useEffect(() => {
    setDraft('');
    setReplyingTo(null);
    setEditingMsg(null);
    setActionError(null);
    setActionNotice(null);
    setUploadState(null);
    setTypingNames([]);
    setActiveSubView('chat');
    setMenuOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    setHighlightedMsgId(null);
    setLightboxMsg(null);
    savedScrollTopRef.current = null;
    prevLastMsgIdRef.current = null;

    if (isPersistedChat && hasChatActivity(chat)) {
      void syncChatMembersInRtdb(chat.chatId, chat.members);
    }
    const unsubTyping = isPersistedChat
      ? subscribeToTyping(chat.chatId, currentUid, setTypingNames)
      : () => {};

    return () => {
      unsubTyping();
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      if (isCurrentlyTypingRef.current) {
        isCurrentlyTypingRef.current = false;
        void setTypingStatus(chat.chatId, currentUid, currentUserName, false);
      }
    };
  }, [chat.chatId, isPersistedChat, currentUid, currentUserName]);

  // Mark chat read ONLY when persisted and actively viewing the chat timeline
  useEffect(() => {
    if (!isPersistedChat || activeSubView !== 'chat') return;
    const lastMsgMs = timestampToMillis(chat.lastMessageAt);
    const myReadMs = timestampToMillis(chat.readCursors?.[currentUid]);
    if (
      unreadForMe > 0 ||
      (lastMsgMs &&
        chat.lastMessageSenderId &&
        chat.lastMessageSenderId !== currentUid &&
        (!myReadMs || myReadMs < lastMsgMs))
    ) {
      markChatAsRead(chat.chatId, currentUid).catch(() => {});
    }
  }, [
    activeSubView,
    chat.chatId,
    chat.lastMessageAt,
    chat.lastMessageSenderId,
    chat.readCursors,
    currentUid,
    unreadForMe,
  ]);

  // Auto-scroll on genuinely new incoming/outgoing messages while in chat view
  useEffect(() => {
    const newest = visibleMessages.length > 0 ? visibleMessages[visibleMessages.length - 1].messageId : null;
    if (activeSubView === 'chat' && newest && newest !== prevLastMsgIdRef.current) {
      scrollEndRef.current?.scrollIntoView({
        behavior: prevLastMsgIdRef.current ? 'smooth' : 'auto',
      });
      prevLastMsgIdRef.current = newest;
    }
  }, [visibleMessages, activeSubView]);

  // Restore exact pixel scroll position when returning from Profile / Wallpaper / Media Gallery
  useLayoutEffect(() => {
    if (activeSubView === 'chat' && savedScrollTopRef.current !== null && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = savedScrollTopRef.current;
      savedScrollTopRef.current = null;
    }
  }, [activeSubView]);

  const openSubView = (next: ActiveSubView) => {
    if (activeSubView === 'chat' && next !== 'chat' && scrollContainerRef.current) {
      savedScrollTopRef.current = scrollContainerRef.current.scrollTop;
    }
    setMenuOpen(false);
    setActiveSubView(next);
  };

  const jumpToMessageInChat = (messageId: string) => {
    savedScrollTopRef.current = null;
    setActiveSubView('chat');
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      const el = document.getElementById(`nx-msg-${messageId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
    window.setTimeout(() => {
      setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
    }, 2600);
  };

  useEffect(() => {
    if (!searchOpen || searchMatches.length === 0) return;
    const bounded = ((searchMatchIdx % searchMatches.length) + searchMatches.length) % searchMatches.length;
    const targetId = searchMatches[bounded];
    setHighlightedMsgId(targetId);
    const el = document.getElementById(`nx-msg-${targetId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [searchMatchIdx, searchMatches, searchOpen]);

  const clearTypingNow = () => {
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (isCurrentlyTypingRef.current) {
      isCurrentlyTypingRef.current = false;
      void setTypingStatus(chat.chatId, currentUid, currentUserName, false);
    }
  };

  const handleDraftChange = (nextVal: string) => {
    setDraft(nextVal);
    if (isBlockedByMe || !isPersistedChat) return;

    if (nextVal.trim().length > 0) {
      if (!isCurrentlyTypingRef.current) {
        isCurrentlyTypingRef.current = true;
        void setTypingStatus(chat.chatId, currentUid, currentUserName, true);
      }
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
      }
      typingTimeoutRef.current = window.setTimeout(() => {
        isCurrentlyTypingRef.current = false;
        void setTypingStatus(chat.chatId, currentUid, currentUserName, false);
      }, 3000);
    } else {
      clearTypingNow();
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isBlockedByMe) return;

    const validationErr = validateMessageText(draft);
    if (validationErr) {
      setActionError(validationErr);
      return;
    }

    setSending(true);
    setActionError(null);
    clearTypingNow();
    try {
      if (editingMsg) {
        const isLatest =
          messages.length > 0 &&
          messages[messages.length - 1].messageId === editingMsg.messageId;
        await editTextMessage({
          chatId: chat.chatId,
          messageId: editingMsg.messageId,
          newText: draft,
          isLatestMessage: isLatest,
        });
        setEditingMsg(null);
        setDraft('');
      } else {
        await sendTextMessage({
          chatId: chat.chatId,
          senderId: currentUid,
          recipientIds: otherMemberIds,
          text: draft,
          replyTo: replyingTo,
        });
        setDraft('');
        setReplyingTo(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send message.';
      setActionError(
        msg.includes('PERMISSION_DENIED') || msg.includes('Missing or insufficient permissions')
          ? 'Unable to send message (you may be blocked by this user or no longer a member).'
          : msg,
      );
    } finally {
      setSending(false);
    }
  };

  const handleAttachmentPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || isBlockedByMe) return;

    setActionError(null);
    setUploadState({ fileName: file.name, percent: 0 });
    clearTypingNow();

    try {
      await sendMediaMessage({
        chatId: chat.chatId,
        senderId: currentUid,
        recipientIds: otherMemberIds,
        file,
        caption: draft,
        replyTo: replyingTo,
        onProgress: (percent) => setUploadState({ fileName: file.name, percent }),
      });
      setDraft('');
      setReplyingTo(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to upload attachment.');
    } finally {
      setUploadState(null);
    }
  };

  const resolveSenderName = (senderId: string): string => {
    if (senderId === currentUid) return 'You';
    return peersByUid[senderId]?.displayName || 'Member';
  };

  const getDeliveryState = (msg: ChatMessage): 'pending' | 'sent' | 'delivered' | 'read' => {
    const msgMs = timestampToMillis(msg.createdAt);
    if (msgMs === null) return 'pending';
    if (otherMemberIds.length === 0) return 'sent';

    const readCursors = chat.readCursors ?? {};
    const deliveredCursors = chat.deliveredCursors ?? {};

    const anyRead = otherMemberIds.some((uid) => {
      const ms = timestampToMillis(readCursors[uid]);
      return ms !== null && ms >= msgMs;
    });
    if (anyRead) return 'read';

    const anyDelivered = otherMemberIds.some((uid) => {
      const ms = timestampToMillis(deliveredCursors[uid]);
      return ms !== null && ms >= msgMs;
    });
    if (anyDelivered) return 'delivered';

    return 'sent';
  };

  const handleTogglePin = () => {
    void updateChatPrefs(currentUid, chat.chatId, chatPrefs, { pinned: !chatPrefs?.pinned });
  };
  const handleToggleMute = () => {
    void updateChatPrefs(currentUid, chat.chatId, chatPrefs, { muted: !chatPrefs?.muted });
  };
  const handleToggleArchive = () => {
    void updateChatPrefs(currentUid, chat.chatId, chatPrefs, { archived: !chatPrefs?.archived });
  };

  const handleClearChat = async () => {
    await clearChatForUser(currentUid, chat.chatId, chatPrefs);
    setActionNotice('Chat cleared for your account.');
    window.setTimeout(() => setActionNotice(null), 2600);
  };

  const handleExportChat = () => {
    exportChatTranscript({
      chatTitle: headerTitle,
      messages: visibleMessages,
      currentUid,
      peersByUid,
    });
    setActionNotice('Chat transcript exported.');
    window.setTimeout(() => setActionNotice(null), 2600);
  };

  const handleBlockToggle = async () => {
    if (!peerUid || isGroup) return;
    setActionError(null);
    if (isBlockedByMe) {
      await unblockUser(currentUid, peerUid);
    } else {
      await blockUser(currentUid, peerUid);
    }
  };

  const handleReportUser = async (reason: string) => {
    if (!peerUid || isGroup) return;
    await reportUser({
      reporterUid: currentUid,
      reportedUid: peerUid,
      chatId: chat.chatId,
      reason,
    });
  };

  // Explicit opt-in "Share Contact" ONLY — never triggered by opening a profile
  const handleShareContactExplicit = async () => {
    if (!peer || isBlockedByMe) return;
    const handleText = peer.username ? `@${peer.username}` : peer.uid;
    await sendTextMessage({
      chatId: chat.chatId,
      senderId: currentUid,
      recipientIds: otherMemberIds,
      text: `Contact: ${peer.displayName} (${handleText})`,
      replyTo: null,
    });
  };

  const runMenuConfirmed = async () => {
    setMenuBusy(true);
    setActionError(null);
    try {
      if (menuConfirm === 'clear') {
        await handleClearChat();
      } else if (menuConfirm === 'block') {
        await handleBlockToggle();
      } else if (menuConfirm === 'report') {
        await handleReportUser(menuReportReason);
        setMenuReportReason('');
        setActionNotice('Report submitted privately. Thank you.');
        window.setTimeout(() => setActionNotice(null), 3000);
      }
      setMenuConfirm(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to complete action.');
    } finally {
      setMenuBusy(false);
    }
  };

  const datePillStyle: React.CSSProperties = wallpaperAppearance.hasCustomBackground
    ? {
        backgroundColor:
          wallpaperAppearance.isDarkSurface === true
            ? 'rgba(15, 23, 42, 0.72)'
            : 'rgba(255, 255, 255, 0.85)',
        color: wallpaperAppearance.isDarkSurface === true ? '#F8FAFC' : '#0F172A',
        padding: '4px 12px',
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 600,
      }
    : {};

  const metaColorOnWallpaper =
    wallpaperAppearance.hasCustomBackground && wallpaperAppearance.isDarkSurface === true
      ? 'rgba(241, 245, 249, 0.85)'
      : wallpaperAppearance.hasCustomBackground && wallpaperAppearance.isDarkSurface === false
        ? 'rgba(15, 23, 42, 0.75)'
        : 'var(--nx-text-muted)';

  return (
    <div className="nx-conversation-wrap">
      {/* Main Conversation Timeline (kept mounted so Back restores exact scroll position!) */}
      <section
        className="nx-conversation-main"
        style={{ display: activeSubView === 'chat' ? 'flex' : 'none' }}
        aria-label={`Conversation with ${headerTitle}`}
      >
        {/* Top Header — Tapping peer avatar/name opens READ-ONLY Contact/Group Info */}
        <header className="nx-conversation-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
            <button
              type="button"
              className="nx-icon-btn nx-mobile-back"
              onClick={onBackMobile}
              aria-label="Back to chat list"
            >
              <ArrowLeft size={20} />
            </button>

            <button
              type="button"
              className="nx-conv-profile-trigger"
              onClick={() => openSubView('info')}
              aria-label={isGroup ? `Open ${headerTitle} group info` : `View ${headerTitle}'s profile`}
            >
              <Avatar
                name={headerTitle}
                photoUrl={headerPhotoUrl}
                size="md"
                online={canShowPeerPresence && Boolean(peerPresence?.isOnline)}
                ringColor="var(--nx-bg-sidebar)"
              />
              <div style={{ minWidth: 0, textAlign: 'left' }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 15,
                    color: 'var(--nx-text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {headerTitle}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 500,
                    color:
                      typingNames.length > 0 || (canShowPeerPresence && peerPresence?.isOnline)
                        ? 'var(--nx-online)'
                        : 'var(--nx-text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {headerStatusText}
                </div>
              </div>
            </button>
          </div>

          {/* Header Actions: Search, Quick Info, Three-Dot Menu */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
            <button
              type="button"
              className="nx-icon-btn"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                setSearchMatchIdx(0);
              }}
              title="Search in conversation"
              aria-label="Search in conversation"
              style={{
                color: searchOpen ? 'var(--nx-brand)' : undefined,
                backgroundColor: searchOpen ? 'var(--nx-brand-container)' : undefined,
              }}
            >
              <Search size={18} />
            </button>

            <button
              type="button"
              className="nx-icon-btn"
              onClick={() => openSubView('info')}
              title={isGroup ? 'Group info' : 'Contact info'}
              aria-label={isGroup ? 'Group info' : 'Contact info'}
            >
              <Info size={18} />
            </button>

            {/* Three-Dot Overflow Menu */}
            <div ref={menuWrapRef} style={{ position: 'relative' }}>
              <button
                type="button"
                className="nx-icon-btn"
                onClick={() => setMenuOpen((prev) => !prev)}
                title="Chat options"
                aria-label="More chat options"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
              >
                <MoreVertical size={18} />
              </button>

              {menuOpen && (
                <div className="nx-menu-dropdown" role="menu" aria-label="Conversation menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => openSubView('info')}
                  >
                    <Info size={15} />
                    <span>{isGroup ? 'Group Info' : 'Contact Info'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setWallpaperReturnView('chat');
                      openSubView('wallpaper');
                    }}
                  >
                    <ImageIcon size={15} />
                    <span>Chat Wallpaper</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setMediaInitialTab('media');
                      setMediaReturnView('chat');
                      openSubView('media');
                    }}
                  >
                    <FileText size={15} />
                    <span>Media, Links and Docs</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      setSearchOpen(true);
                      setSearchMatchIdx(0);
                    }}
                  >
                    <Search size={15} />
                    <span>Search Messages</span>
                  </button>

                  <div className="nx-menu-divider" />

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      handleToggleMute();
                    }}
                  >
                    <BellOff size={15} />
                    <span>{chatPrefs?.muted ? 'Unmute Notifications' : 'Mute Notifications'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      handleTogglePin();
                    }}
                  >
                    <Pin size={15} />
                    <span>{chatPrefs?.pinned ? 'Unpin Chat' : 'Pin Chat'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      handleToggleArchive();
                    }}
                  >
                    <Archive size={15} />
                    <span>{chatPrefs?.archived ? 'Unarchive Chat' : 'Archive Chat'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item"
                    onClick={() => {
                      setMenuOpen(false);
                      handleExportChat();
                    }}
                  >
                    <Download size={15} />
                    <span>Export Chat</span>
                  </button>

                  <div className="nx-menu-divider" />

                  <button
                    type="button"
                    role="menuitem"
                    className="nx-menu-item nx-menu-item-danger"
                    onClick={() => {
                      setMenuOpen(false);
                      setMenuConfirm('clear');
                    }}
                  >
                    <Trash2 size={15} />
                    <span>Clear Chat</span>
                  </button>

                  {!isGroup && peerUid && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="nx-menu-item nx-menu-item-danger"
                        onClick={() => {
                          setMenuOpen(false);
                          setMenuConfirm('block');
                        }}
                      >
                        {isBlockedByMe ? <UserCheck size={15} /> : <UserX size={15} />}
                        <span>{isBlockedByMe ? 'Unblock User' : 'Block User'}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="nx-menu-item nx-menu-item-danger"
                        onClick={() => {
                          setMenuOpen(false);
                          setMenuConfirm('report');
                        }}
                      >
                        <Flag size={15} />
                        <span>Report User</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Live Search in Conversation Bar */}
        {searchOpen && (
          <div className="nx-search-bar">
            <Search size={15} style={{ color: 'var(--nx-text-secondary)', flexShrink: 0 }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchMatchIdx(0);
              }}
              placeholder="Search messages in this chat..."
              aria-label="Search messages in this conversation"
              autoFocus
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: 'var(--nx-text-primary)',
                fontSize: 13.5,
                minWidth: 0,
              }}
            />
            {searchQuery.trim() && (
              <span style={{ fontSize: 12, color: 'var(--nx-text-secondary)', whiteSpace: 'nowrap' }}>
                {searchMatches.length > 0
                  ? `${((searchMatchIdx % searchMatches.length) + searchMatches.length) % searchMatches.length + 1} / ${searchMatches.length}`
                  : '0 matches'}
              </span>
            )}
            <button
              type="button"
              className="nx-icon-btn"
              style={{ width: 28, height: 28 }}
              disabled={searchMatches.length === 0}
              onClick={() => setSearchMatchIdx((i) => i - 1)}
              aria-label="Previous match"
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              style={{ width: 28, height: 28 }}
              disabled={searchMatches.length === 0}
              onClick={() => setSearchMatchIdx((i) => i + 1)}
              aria-label="Next match"
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              style={{ width: 28, height: 28 }}
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
                setHighlightedMsgId(null);
              }}
              aria-label="Close search"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* Scrollable Message Timeline with Per-User Per-Chat Wallpaper */}
        <div
          ref={scrollContainerRef}
          className="nx-messages-scroll"
          style={wallpaperAppearance.style}
        >
          {hasMore && !clearedAtMs ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
              <Button variant="secondary" size="sm" disabled={loadingOlder} onClick={loadOlder}>
                {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
              </Button>
            </div>
          ) : (
            visibleMessages.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                {wallpaperAppearance.hasCustomBackground ? (
                  <span style={datePillStyle}>Beginning of conversation</span>
                ) : (
                  <Badge variant="subtle">Beginning of conversation</Badge>
                )}
              </div>
            )
          )}

          {loading ? (
            <div style={{ textAlign: 'center', color: metaColorOnWallpaper, padding: 24 }}>
              Loading messages...
            </div>
          ) : visibleMessages.length === 0 ? (
            <div
              style={{
                margin: 'auto',
                textAlign: 'center',
                padding: '18px 22px',
                borderRadius: 'var(--nx-radius-lg)',
                backgroundColor: wallpaperAppearance.hasCustomBackground
                  ? wallpaperAppearance.isDarkSurface
                    ? 'rgba(15, 23, 42, 0.74)'
                    : 'rgba(255, 255, 255, 0.86)'
                  : 'transparent',
                color: wallpaperAppearance.hasCustomBackground
                  ? wallpaperAppearance.isDarkSurface
                    ? '#F8FAFC'
                    : '#0F172A'
                  : 'var(--nx-text-secondary)',
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                {clearedAtMs ? 'Chat cleared' : `Say hello to ${headerTitle}`}
              </div>
              <div style={{ fontSize: 13, opacity: 0.85 }}>
                Messages and media sync in real time across Web and Android.
              </div>
            </div>
          ) : (
            visibleMessages.map((msg) => {
              const isMe = msg.senderId === currentUid;
              const senderLabel = resolveSenderName(msg.senderId);
              const delivery = isMe ? getDeliveryState(msg) : null;
              const isHighlighted = highlightedMsgId === msg.messageId;

              return (
                <div
                  key={msg.messageId}
                  id={`nx-msg-${msg.messageId}`}
                  className={isHighlighted ? 'nx-msg-highlight' : undefined}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: isMe ? 'flex-end' : 'flex-start',
                    gap: 4,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: isMe ? metaColorOnWallpaper : 'var(--nx-brand)',
                      backgroundColor:
                        !isMe && wallpaperAppearance.hasCustomBackground
                          ? wallpaperAppearance.isDarkSurface
                            ? 'rgba(15, 23, 42, 0.65)'
                            : 'rgba(255, 255, 255, 0.82)'
                          : 'transparent',
                      borderRadius: 6,
                      padding: '1px 6px',
                    }}
                  >
                    {senderLabel}
                  </span>

                  <div
                    style={{
                      maxWidth: 'min(78%, 540px)',
                      padding: '10px 14px',
                      borderRadius: isMe ? '18px 18px 5px 18px' : '18px 18px 18px 5px',
                      backgroundColor: msg.deleted
                        ? 'var(--nx-bg-elevated)'
                        : isMe
                          ? 'var(--nx-bubble-out)'
                          : 'var(--nx-bubble-in)',
                      color: msg.deleted
                        ? 'var(--nx-text-muted)'
                        : isMe
                          ? 'var(--nx-bubble-out-text)'
                          : 'var(--nx-bubble-in-text)',
                      border: msg.deleted
                        ? '1px dashed var(--nx-border)'
                        : wallpaperAppearance.hasCustomBackground
                          ? '1px solid rgba(15, 23, 42, 0.12)'
                          : 'none',
                      boxShadow: wallpaperAppearance.hasCustomBackground
                        ? '0 2px 10px rgba(0, 0, 0, 0.14)'
                        : undefined,
                      fontSize: 14,
                      lineHeight: 1.48,
                      wordBreak: 'break-word',
                    }}
                  >
                    {msg.replyTo && !msg.deleted && (
                      <div
                        style={{
                          padding: '6px 10px',
                          marginBottom: 8,
                          borderRadius: 'var(--nx-radius-sm)',
                          borderLeft: `3px solid ${isMe ? 'rgba(255,255,255,0.75)' : 'var(--nx-brand)'}`,
                          backgroundColor: isMe ? 'rgba(0,0,0,0.16)' : 'var(--nx-bg-elevated)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{msg.replyTo.senderName}</div>
                        <div
                          style={{
                            opacity: 0.85,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {msg.replyTo.text}
                        </div>
                      </div>
                    )}

                    {msg.deleted ? (
                      <em style={{ fontStyle: 'italic' }}>This message was deleted</em>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {/* Image Attachment (Click to open full-screen viewer) */}
                        {msg.media && msg.type === 'image' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => setLightboxMsg(msg)}
                              style={{
                                border: 'none',
                                padding: 0,
                                background: 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                              aria-label={`Preview ${msg.media.fileName}`}
                            >
                              <img
                                src={msg.media.url}
                                alt={msg.media.fileName}
                                style={{
                                  maxWidth: '100%',
                                  maxHeight: 280,
                                  borderRadius: 'var(--nx-radius-md)',
                                  display: 'block',
                                  objectFit: 'cover',
                                }}
                              />
                            </button>
                            <a
                              href={msg.media.url}
                              download={msg.media.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 12,
                                color: isMe ? 'rgba(255,255,255,0.9)' : 'var(--nx-brand)',
                                textDecoration: 'none',
                                fontWeight: 600,
                              }}
                            >
                              <Download size={13} /> Download {msg.media.fileName} (
                              {formatFileSize(msg.media.sizeBytes)})
                            </a>
                          </div>
                        )}

                        {msg.media && msg.type === 'video' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <video
                              controls
                              src={msg.media.url}
                              style={{
                                maxWidth: '100%',
                                maxHeight: 260,
                                borderRadius: 'var(--nx-radius-md)',
                              }}
                            />
                            <a
                              href={msg.media.url}
                              download={msg.media.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 12,
                                color: isMe ? '#FFFFFF' : 'var(--nx-brand)',
                                textDecoration: 'none',
                                fontWeight: 600,
                              }}
                            >
                              <Download size={13} /> Download video (
                              {formatFileSize(msg.media.sizeBytes)})
                            </a>
                          </div>
                        )}

                        {msg.media && msg.type === 'audio' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <audio controls src={msg.media.url} style={{ maxWidth: 260 }} />
                            <a
                              href={msg.media.url}
                              download={msg.media.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 12,
                                color: isMe ? '#FFFFFF' : 'var(--nx-brand)',
                                textDecoration: 'none',
                                fontWeight: 600,
                              }}
                            >
                              <Download size={13} /> {msg.media.fileName} (
                              {formatFileSize(msg.media.sizeBytes)})
                            </a>
                          </div>
                        )}

                        {msg.media && msg.type === 'document' && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: '10px 12px',
                              borderRadius: 'var(--nx-radius-md)',
                              backgroundColor: isMe
                                ? 'rgba(0,0,0,0.18)'
                                : 'var(--nx-bg-elevated)',
                            }}
                          >
                            <FileText size={22} style={{ flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  fontSize: 13,
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {msg.media.fileName}
                              </div>
                              <div style={{ fontSize: 11.5, opacity: 0.8 }}>
                                {formatFileSize(msg.media.sizeBytes)}
                              </div>
                            </div>
                            <a
                              href={msg.media.url}
                              download={msg.media.fileName}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Download ${msg.media.fileName}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '6px 10px',
                                borderRadius: 'var(--nx-radius-sm)',
                                backgroundColor: isMe
                                  ? 'rgba(255,255,255,0.2)'
                                  : 'var(--nx-brand)',
                                color: '#FFFFFF',
                                fontSize: 12,
                                fontWeight: 600,
                                textDecoration: 'none',
                              }}
                            >
                              <Download size={13} /> Download
                            </a>
                          </div>
                        )}

                        {msg.text && (
                          <span>
                            {splitTextWithSafeLinks(msg.text).map((seg, idx) =>
                              seg.href ? (
                                <a
                                  key={idx}
                                  href={seg.href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    color: isMe ? '#E0F2FE' : 'var(--nx-brand)',
                                    textDecoration: 'underline',
                                  }}
                                >
                                  {seg.text}
                                </a>
                              ) : (
                                <React.Fragment key={idx}>{seg.text}</React.Fragment>
                              ),
                            )}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Timestamp + Delivery/Read Ticks + Actions */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 11,
                      color: metaColorOnWallpaper,
                      padding: '1px 6px',
                      borderRadius: 6,
                      backgroundColor: wallpaperAppearance.hasCustomBackground
                        ? wallpaperAppearance.isDarkSurface
                          ? 'rgba(15, 23, 42, 0.5)'
                          : 'rgba(255, 255, 255, 0.72)'
                        : 'transparent',
                    }}
                  >
                    <span>
                      {formatMessageTime(msg.createdAt)}
                      {msg.editedAt && !msg.deleted ? ' · edited' : ''}
                    </span>

                    {isMe && delivery && (
                      <span
                        title={
                          delivery === 'read'
                            ? 'Read'
                            : delivery === 'delivered'
                              ? 'Delivered'
                              : delivery === 'sent'
                                ? 'Sent'
                                : 'Sending'
                        }
                        aria-label={`Message status: ${delivery}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          color: delivery === 'read' ? 'var(--nx-brand)' : metaColorOnWallpaper,
                        }}
                      >
                        {delivery === 'pending' ? (
                          <Clock size={12} />
                        ) : delivery === 'sent' ? (
                          <Check size={13} />
                        ) : (
                          <CheckCheck size={14} />
                        )}
                      </span>
                    )}

                    {!msg.deleted && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(null);
                            setReplyingTo({
                              messageId: msg.messageId,
                              senderId: msg.senderId,
                              senderName: isMe ? currentUserName : senderLabel,
                              text: (msg.text || msg.media?.fileName || msg.type).slice(0, 140),
                            });
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: metaColorOnWallpaper,
                            padding: '2px 4px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            fontSize: 11,
                          }}
                        >
                          <Reply size={12} /> Reply
                        </button>

                        {isMe && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(null);
                              setEditingMsg(msg);
                              setDraft(msg.text);
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: metaColorOnWallpaper,
                              padding: '2px 4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              fontSize: 11,
                            }}
                          >
                            <Pencil size={12} /> Edit
                          </button>
                        )}

                        {isMe && (
                          <button
                            type="button"
                            onClick={() => {
                              const isLatest =
                                messages.length > 0 &&
                                messages[messages.length - 1].messageId === msg.messageId;
                              void deleteOwnMessage({
                                chatId: chat.chatId,
                                messageId: msg.messageId,
                                isLatestMessage: isLatest,
                              });
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--nx-danger)',
                              padding: '2px 4px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                              fontSize: 11,
                            }}
                          >
                            <Trash2 size={12} /> Delete
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {typingNames.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  padding: '8px 14px',
                  borderRadius: '18px 18px 18px 5px',
                  backgroundColor: 'var(--nx-bubble-in)',
                  color: 'var(--nx-online)',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                {typingNames.join(', ')} typing...
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Composer Area */}
        <div className="nx-composer-area">
          {actionNotice && (
            <div
              role="status"
              style={{
                padding: '8px 12px',
                marginBottom: 8,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-brand-container)',
                color: 'var(--nx-brand)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {actionNotice}
            </div>
          )}

          {(error || actionError) && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 12px',
                marginBottom: 8,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-danger-bg)',
                color: 'var(--nx-danger)',
                fontSize: 12.5,
              }}
            >
              <AlertCircle size={15} />
              <span>{actionError || error}</span>
            </div>
          )}

          {uploadState && (
            <div
              role="status"
              style={{
                padding: '8px 14px',
                marginBottom: 8,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-bg-panel)',
                border: '1px solid var(--nx-border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <span>Uploading {uploadState.fileName}</span>
                <span style={{ color: 'var(--nx-brand)' }}>{uploadState.percent}%</span>
              </div>
              <div
                style={{
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: 'var(--nx-bg-elevated)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${uploadState.percent}%`,
                    height: '100%',
                    backgroundColor: 'var(--nx-brand)',
                    transition: 'width 120ms ease',
                  }}
                />
              </div>
            </div>
          )}

          {replyingTo && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '8px 14px',
                marginBottom: 8,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-bg-panel)',
                border: '1px solid var(--nx-border)',
                borderLeft: '3px solid var(--nx-brand)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--nx-brand)' }}>
                  Replying to {replyingTo.senderName}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--nx-text-secondary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {replyingTo.text}
                </div>
              </div>
              <button
                type="button"
                className="nx-icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => setReplyingTo(null)}
                aria-label="Cancel reply"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {editingMsg && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '8px 14px',
                marginBottom: 8,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-brand-container)',
                border: '1px solid var(--nx-border)',
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--nx-brand)' }}>
                Editing message
              </div>
              <button
                type="button"
                className="nx-icon-btn"
                style={{ width: 28, height: 28 }}
                onClick={() => {
                  setEditingMsg(null);
                  setDraft('');
                }}
                aria-label="Cancel edit"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {isBlockedByMe ? (
            <div
              className="nx-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '12px 16px',
              }}
            >
              <span style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                You blocked <strong>{headerTitle}</strong>. Unblock to send messages.
              </span>
              <Button variant="primary" size="sm" onClick={() => void handleBlockToggle()}>
                Unblock
              </Button>
            </div>
          ) : (
            <form className="nx-composer-pill" onSubmit={handleSubmit}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,audio/*,.pdf,.txt,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx"
                onChange={handleAttachmentPicked}
                style={{ display: 'none' }}
                aria-label="Attach image, video, audio, or document"
              />
              <button
                type="button"
                className="nx-icon-btn"
                style={{ width: 34, height: 34 }}
                disabled={Boolean(uploadState)}
                onClick={() => fileInputRef.current?.click()}
                title="Attach image, video, audio, or document"
                aria-label="Attach media file"
              >
                <Paperclip size={18} />
              </button>

              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder={editingMsg ? 'Edit your message...' : 'Type a message...'}
                aria-label="Message input"
                style={{
                  flex: 1,
                  border: 'none',
                  outline: 'none',
                  background: 'transparent',
                  fontSize: 14,
                  color: 'var(--nx-text-primary)',
                  minWidth: 0,
                }}
              />

              <button
                type="submit"
                disabled={sending || Boolean(uploadState) || !draft.trim()}
                aria-label={editingMsg ? 'Save edited message' : 'Send message'}
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: '50%',
                  border: 'none',
                  backgroundColor: 'var(--nx-brand)',
                  color: '#FFFFFF',
                  opacity: sending || Boolean(uploadState) || !draft.trim() ? 0.55 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {editingMsg ? <Check size={17} /> : <Send size={16} />}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Dedicated Read-Only Contact / Group Info Subview */}
      {activeSubView === 'info' &&
        (isGroup ? (
          <GroupInfoDrawer
            currentUid={currentUid}
            chat={chat}
            peersByUid={peersByUid}
            presenceByUid={presenceByUid}
            prefs={chatPrefs}
            onBack={() => setActiveSubView('chat')}
            onOpenWallpaper={() => {
              setWallpaperReturnView('info');
              setActiveSubView('wallpaper');
            }}
            onOpenMediaGallery={(tab) => {
              setMediaInitialTab(tab ?? 'media');
              setMediaReturnView('info');
              setActiveSubView('media');
            }}
            onQuickViewMedia={(msg) => setLightboxMsg(msg)}
            onOpenSearch={() => {
              setActiveSubView('chat');
              setSearchOpen(true);
            }}
            onExportChat={handleExportChat}
            onClearChat={handleClearChat}
            onTogglePin={handleTogglePin}
            onToggleMute={handleToggleMute}
            onToggleArchive={handleToggleArchive}
            onLeftGroup={onLeftGroup}
          />
        ) : (
          <ChatInfoPanel
            chatId={chat.chatId}
            peer={peer}
            peerUid={peerUid}
            peerPresence={peerPresence}
            chatPrefs={chatPrefs}
            isBlocked={isBlockedByMe}
            onBack={() => setActiveSubView('chat')}
            onOpenWallpaper={() => {
              setWallpaperReturnView('info');
              setActiveSubView('wallpaper');
            }}
            onOpenMediaGallery={(tab) => {
              setMediaInitialTab(tab ?? 'media');
              setMediaReturnView('info');
              setActiveSubView('media');
            }}
            onQuickViewMedia={(msg) => setLightboxMsg(msg)}
            onOpenSearch={() => {
              setActiveSubView('chat');
              setSearchOpen(true);
            }}
            onTogglePin={handleTogglePin}
            onToggleMute={handleToggleMute}
            onToggleArchive={handleToggleArchive}
            onExportChat={handleExportChat}
            onClearChat={handleClearChat}
            onToggleBlock={handleBlockToggle}
            onReportUser={handleReportUser}
            onShareContactExplicit={handleShareContactExplicit}
          />
        ))}

      {/* Dedicated Wallpaper Customization Screen */}
      {activeSubView === 'wallpaper' && (
        <ChatWallpaperPanel
          currentUid={currentUid}
          chatId={chat.chatId}
          chatTitle={headerTitle}
          chatPrefs={chatPrefs}
          onClose={() => setActiveSubView(wallpaperReturnView)}
        />
      )}

      {/* Dedicated 3-Tab Media, Links & Docs Gallery Screen */}
      {activeSubView === 'media' && (
        <ChatMediaGallery
          chatId={chat.chatId}
          chatTitle={headerTitle}
          currentUid={currentUid}
          peersByUid={peersByUid}
          clearedAtMs={clearedAtMs}
          initialTab={mediaInitialTab}
          onBack={() => setActiveSubView(mediaReturnView)}
          onJumpToMessage={jumpToMessageInChat}
        />
      )}

      {/* Full-Screen Media Lightbox Viewer */}
      {lightboxMsg && (
        <MediaLightboxModal
          message={lightboxMsg}
          senderLabel={resolveSenderName(lightboxMsg.senderId)}
          onClose={() => setLightboxMsg(null)}
          onJumpToMessage={activeSubView !== 'chat' ? jumpToMessageInChat : undefined}
        />
      )}

      {/* Confirmation Dialog for Header Three-Dot Menu Destructive Actions */}
      {menuConfirm && (
        <div
          className="nx-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !menuBusy && setMenuConfirm(null)}
        >
          <div className="nx-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--nx-text-primary)' }}>
              {menuConfirm === 'clear'
                ? 'Clear this chat?'
                : menuConfirm === 'block'
                  ? isBlockedByMe
                    ? `Unblock ${headerTitle}?`
                    : `Block ${headerTitle}?`
                  : `Report ${headerTitle}`}
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--nx-text-secondary)', lineHeight: 1.5 }}>
              {menuConfirm === 'clear'
                ? 'Messages before now will be hidden only for your account across your devices.'
                : menuConfirm === 'block'
                  ? isBlockedByMe
                    ? `Allow ${headerTitle} to message you again.`
                    : `Blocked contacts cannot send you messages in this conversation.`
                  : 'Tell us why you are reporting this user. Reports are stored privately.'}
            </p>
            {menuConfirm === 'report' && (
              <textarea
                value={menuReportReason}
                onChange={(e) => setMenuReportReason(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Describe spam, harassment, or abuse (min 3 characters)..."
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: 'var(--nx-radius-md)',
                  border: '1px solid var(--nx-border)',
                  backgroundColor: 'var(--nx-bg-elevated)',
                  color: 'var(--nx-text-primary)',
                  fontFamily: 'inherit',
                  fontSize: 13.5,
                }}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button
                variant="secondary"
                size="sm"
                disabled={menuBusy}
                onClick={() => setMenuConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                variant={menuConfirm === 'block' && isBlockedByMe ? 'primary' : 'danger'}
                size="sm"
                disabled={menuBusy || (menuConfirm === 'report' && menuReportReason.trim().length < 3)}
                onClick={runMenuConfirmed}
              >
                {menuBusy
                  ? 'Working...'
                  : menuConfirm === 'clear'
                    ? 'Clear Chat'
                    : menuConfirm === 'block'
                      ? isBlockedByMe
                        ? 'Unblock'
                        : 'Block'
                      : 'Submit Report'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
