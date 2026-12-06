import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Info,
  PanelRight,
  Paperclip,
  Pencil,
  Pin,
  Reply,
  Send,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { Avatar, Badge, Button } from '../design-system/components';
import { GroupInfoDrawer } from './GroupInfoDrawer';
import {
  blockUser,
  deleteOwnMessage,
  editTextMessage,
  markChatAsRead,
  sendMediaMessage,
  sendTextMessage,
  unblockUser,
  updateChatPrefs,
  validateMessageText,
} from '../firebase/chatService';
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
import { useChatMessages } from '../hooks/useChatMessages';
import type {
  ChatDocument,
  ChatMessage,
  ComputedPresence,
  ReplyToSnapshot,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

interface ConversationPanelProps {
  currentUid: string;
  currentUserName: string;
  chat: ChatDocument;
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
  peersByUid,
  presenceByUid,
  chatPrefs,
  blockedUids,
  onBackMobile,
  onLeftGroup,
}) => {
  const { messages, loading, loadingOlder, hasMore, loadOlder, error } = useChatMessages(
    chat.chatId,
  );

  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ReplyToSnapshot | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [uploadState, setUploadState] = useState<{ fileName: string; percent: number } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(false);
  const [typingNames, setTypingNames] = useState<string[]>([]);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    if (peerPresence?.isOnline) {
      return 'Online';
    }
    const fallbackLastSeen = peerPresence?.lastSeen ?? timestampToMillis(peer?.lastSeen);
    return formatLastSeen(fallbackLastSeen);
  }, [typingNames, isGroup, chat.members.length, onlineMembersCount, peerPresence, peer?.lastSeen]);

  // Reset UI state and sync RTDB chatMembers + typing listener when switching chats
  useEffect(() => {
    setDraft('');
    setReplyingTo(null);
    setEditingMsg(null);
    setActionError(null);
    setUploadState(null);
    setTypingNames([]);
    prevLastMsgIdRef.current = null;

    void syncChatMembersInRtdb(chat.chatId, chat.members);
    const unsubTyping = subscribeToTyping(chat.chatId, currentUid, setTypingNames);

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
  }, [chat.chatId, currentUid, currentUserName]);

  // Mark chat read (O(1) per-user read cursor + unreadCounts reset) when viewing or new incoming arrives
  useEffect(() => {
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
  }, [chat.chatId, chat.lastMessageAt, chat.lastMessageSenderId, chat.readCursors, currentUid, unreadForMe]);

  useEffect(() => {
    const newest = messages.length > 0 ? messages[messages.length - 1].messageId : null;
    if (newest && newest !== prevLastMsgIdRef.current) {
      scrollEndRef.current?.scrollIntoView({
        behavior: prevLastMsgIdRef.current ? 'smooth' : 'auto',
      });
      prevLastMsgIdRef.current = newest;
    }
  }, [messages]);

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
    if (isBlockedByMe) return;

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

  // Efficient cursor-based delivery & read receipt status for sender's own messages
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

  const handleBlockToggle = async () => {
    if (!peerUid || isGroup) return;
    setActionError(null);
    try {
      if (isBlockedByMe) {
        await unblockUser(currentUid, peerUid);
      } else {
        await blockUser(currentUid, peerUid);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update block status.');
    }
  };

  return (
    <div className="nx-conversation-wrap">
      <section className="nx-conversation-main" aria-label={`Conversation with ${headerTitle}`}>
        {/* Top Header */}
        <header className="nx-conversation-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button
              type="button"
              className="nx-icon-btn nx-mobile-back"
              onClick={onBackMobile}
              aria-label="Back to chat list"
            >
              <ArrowLeft size={20} />
            </button>
            <Avatar
              name={headerTitle}
              photoUrl={headerPhotoUrl}
              size="md"
              online={!isGroup && Boolean(peerPresence?.isOnline)}
              ringColor="var(--nx-bg-sidebar)"
            />
            <div style={{ minWidth: 0 }}>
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
                    typingNames.length > 0 || (!isGroup && peerPresence?.isOnline)
                      ? 'var(--nx-online)'
                      : 'var(--nx-text-secondary)',
                }}
              >
                {headerStatusText}
              </div>
            </div>
          </div>

          {/* Synced Chat Actions: Pin, Mute, Archive, Info Drawer */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="nx-icon-btn"
              onClick={handleTogglePin}
              title={chatPrefs?.pinned ? 'Unpin chat' : 'Pin chat'}
              aria-label={chatPrefs?.pinned ? 'Unpin chat' : 'Pin chat'}
              style={{
                color: chatPrefs?.pinned ? 'var(--nx-brand)' : undefined,
                backgroundColor: chatPrefs?.pinned ? 'var(--nx-brand-container)' : undefined,
              }}
            >
              <Pin size={17} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              onClick={handleToggleMute}
              title={chatPrefs?.muted ? 'Unmute conversation' : 'Mute conversation'}
              aria-label={chatPrefs?.muted ? 'Unmute conversation' : 'Mute conversation'}
              style={{
                color: chatPrefs?.muted ? 'var(--nx-brand)' : undefined,
                backgroundColor: chatPrefs?.muted ? 'var(--nx-brand-container)' : undefined,
              }}
            >
              <BellOff size={17} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              onClick={handleToggleArchive}
              title={chatPrefs?.archived ? 'Unarchive conversation' : 'Archive conversation'}
              aria-label={chatPrefs?.archived ? 'Unarchive conversation' : 'Archive conversation'}
              style={{
                color: chatPrefs?.archived ? 'var(--nx-brand)' : undefined,
                backgroundColor: chatPrefs?.archived ? 'var(--nx-brand-container)' : undefined,
              }}
            >
              <Archive size={17} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              onClick={() => setShowInspector((prev) => !prev)}
              title={isGroup ? 'Group info' : 'Contact details'}
              aria-label={isGroup ? 'Group info' : 'Contact details'}
              style={{
                backgroundColor: showInspector ? 'var(--nx-brand-container)' : undefined,
                color: showInspector ? 'var(--nx-brand)' : undefined,
              }}
            >
              <PanelRight size={18} />
            </button>
          </div>
        </header>

        {/* Scrollable Message Timeline */}
        <div className="nx-messages-scroll">
          {hasMore ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
              <Button variant="secondary" size="sm" disabled={loadingOlder} onClick={loadOlder}>
                {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
              </Button>
            </div>
          ) : (
            messages.length > 0 && (
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
                <Badge variant="subtle">Beginning of conversation</Badge>
              </div>
            )
          )}

          {loading ? (
            <div style={{ textAlign: 'center', color: 'var(--nx-text-secondary)', padding: 24 }}>
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div
              style={{
                margin: 'auto',
                textAlign: 'center',
                color: 'var(--nx-text-secondary)',
                padding: '32px 16px',
              }}
            >
              <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)', marginBottom: 4 }}>
                Say hello to {headerTitle}
              </div>
              <div style={{ fontSize: 13 }}>
                Messages and media sync in real time across Web and Android.
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.senderId === currentUid;
              const senderLabel = resolveSenderName(msg.senderId);
              const delivery = isMe ? getDeliveryState(msg) : null;

              return (
                <div
                  key={msg.messageId}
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
                      color: isMe ? 'var(--nx-text-muted)' : 'var(--nx-brand)',
                      padding: '0 6px',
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
                      border: msg.deleted ? '1px dashed var(--nx-border)' : 'none',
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
                        {/* Media Attachment Rendering */}
                        {msg.media && msg.type === 'image' && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <a href={msg.media.url} target="_blank" rel="noreferrer">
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
                            </a>
                            <a
                              href={msg.media.url}
                              download={msg.media.fileName}
                              target="_blank"
                              rel="noreferrer"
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
                              rel="noreferrer"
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
                              <Download size={13} /> Download video ({formatFileSize(msg.media.sizeBytes)})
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
                              rel="noreferrer"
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
                              <Download size={13} /> {msg.media.fileName} ({formatFileSize(msg.media.sizeBytes)})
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
                              rel="noreferrer"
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

                        {msg.text && <span>{msg.text}</span>}
                      </div>
                    )}
                  </div>

                  {/* Timestamp + Cursor Delivery/Read Ticks + Actions */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 11,
                      color: 'var(--nx-text-muted)',
                      padding: '0 4px',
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
                          color: delivery === 'read' ? 'var(--nx-brand)' : 'var(--nx-text-muted)',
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
                            color: 'var(--nx-text-secondary)',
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
                              color: 'var(--nx-text-secondary)',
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

          {/* Upload Progress Bar */}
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
              <Button variant="primary" size="sm" onClick={handleBlockToggle}>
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

      {/* Right Drawer: GroupInfoDrawer for Groups OR Contact Details + Block for 1:1 */}
      {showInspector &&
        (isGroup ? (
          <GroupInfoDrawer
            currentUid={currentUid}
            chat={chat}
            peersByUid={peersByUid}
            presenceByUid={presenceByUid}
            prefs={chatPrefs}
            onTogglePin={handleTogglePin}
            onToggleMute={handleToggleMute}
            onToggleArchive={handleToggleArchive}
            onLeftGroup={onLeftGroup}
          />
        ) : (
          <aside className="nx-inspector" aria-label="Contact details">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <Avatar
                name={headerTitle}
                photoUrl={headerPhotoUrl}
                size="xl"
                online={Boolean(peerPresence?.isOnline)}
                ringColor="var(--nx-bg-sidebar)"
              />
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: 17 }}>{headerTitle}</div>
                <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
                  {peer?.username ? `@${peer.username}` : peerUid}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: peerPresence?.isOnline ? 'var(--nx-online)' : 'var(--nx-text-muted)',
                    marginTop: 4,
                  }}
                >
                  {peerPresence?.isOnline
                    ? `Online (${peerPresence.activeDeviceCount} device${peerPresence.activeDeviceCount > 1 ? 's' : ''})`
                    : formatLastSeen(peerPresence?.lastSeen ?? timestampToMillis(peer?.lastSeen))}
                </div>
              </div>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-bg-elevated)',
                fontSize: 13,
                color: 'var(--nx-text-secondary)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--nx-text-primary)',
                  marginBottom: 6,
                }}
              >
                <Info size={14} /> About
              </div>
              {peer?.bio || 'No bio added yet.'}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Button
                variant={chatPrefs?.pinned ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                leftIcon={<Pin size={14} />}
                onClick={handleTogglePin}
              >
                {chatPrefs?.pinned ? 'Unpin Chat' : 'Pin Chat'}
              </Button>
              <Button
                variant={chatPrefs?.muted ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                leftIcon={<BellOff size={14} />}
                onClick={handleToggleMute}
              >
                {chatPrefs?.muted ? 'Unmute Notifications' : 'Mute Conversation'}
              </Button>
              <Button
                variant={chatPrefs?.archived ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                leftIcon={<Archive size={14} />}
                onClick={handleToggleArchive}
              >
                {chatPrefs?.archived ? 'Unarchive Chat' : 'Archive Chat'}
              </Button>
              <Button
                variant={isBlockedByMe ? 'secondary' : 'danger'}
                size="sm"
                fullWidth
                leftIcon={isBlockedByMe ? <UserCheck size={14} /> : <UserX size={14} />}
                onClick={handleBlockToggle}
              >
                {isBlockedByMe ? `Unblock ${headerTitle}` : `Block ${headerTitle}`}
              </Button>
            </div>
          </aside>
        ))}
    </div>
  );
};
