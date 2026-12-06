import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Info,
  PanelRight,
  Pencil,
  Reply,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar, Badge, Button } from '../design-system/components';
import {
  deleteOwnMessage,
  editTextMessage,
  markChatAsRead,
  sendTextMessage,
  validateMessageText,
} from '../firebase/chatService';
import { formatMessageTime } from '../firebase/formatTime';
import { useChatMessages } from '../hooks/useChatMessages';
import type { ChatDocument, ChatMessage, ReplyToSnapshot, UserProfile } from '../firebase/types';

interface ConversationPanelProps {
  currentUid: string;
  currentUserName: string;
  chat: ChatDocument;
  peer: UserProfile | null;
  onBackMobile: () => void;
}

export const ConversationPanel: React.FC<ConversationPanelProps> = ({
  currentUid,
  currentUserName,
  chat,
  peer,
  onBackMobile,
}) => {
  const { messages, loading, loadingOlder, hasMore, loadOlder, error } = useChatMessages(
    chat.chatId,
  );

  const [draft, setDraft] = useState('');
  const [replyingTo, setReplyingTo] = useState<ReplyToSnapshot | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showInspector, setShowInspector] = useState(false);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);

  const peerUid = chat.members.find((m) => m !== currentUid) ?? '';
  const peerDisplayName = chat.name || peer?.displayName || 'NEXORA User';
  const peerHandle = peer?.username ? `@${peer.username}` : peerUid;
  const unreadForMe = chat.unreadCounts?.[currentUid] ?? 0;

  // Reset draft / edit / reply state when switching chats
  useEffect(() => {
    setDraft('');
    setReplyingTo(null);
    setEditingMsg(null);
    setActionError(null);
    prevLastMsgIdRef.current = null;
  }, [chat.chatId]);

  // Clear unread count whenever viewing this active chat
  useEffect(() => {
    if (unreadForMe > 0) {
      markChatAsRead(chat.chatId, currentUid).catch(() => {});
    }
  }, [chat.chatId, currentUid, unreadForMe]);

  // Auto-scroll to bottom when a brand-new message arrives at the end
  useEffect(() => {
    const newest = messages.length > 0 ? messages[messages.length - 1].messageId : null;
    if (newest && newest !== prevLastMsgIdRef.current) {
      scrollEndRef.current?.scrollIntoView({ behavior: prevLastMsgIdRef.current ? 'smooth' : 'auto' });
      prevLastMsgIdRef.current = newest;
    }
  }, [messages]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationErr = validateMessageText(draft);
    if (validationErr) {
      setActionError(validationErr);
      return;
    }

    setSending(true);
    setActionError(null);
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
          recipientId: peerUid,
          text: draft,
          replyTo: replyingTo,
        });
        setDraft('');
        setReplyingTo(null);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleStartReply = (msg: ChatMessage) => {
    if (msg.deleted) return;
    setEditingMsg(null);
    setReplyingTo({
      messageId: msg.messageId,
      senderId: msg.senderId,
      senderName: msg.senderId === currentUid ? currentUserName : peerDisplayName,
      text: msg.text.slice(0, 140),
    });
  };

  const handleStartEdit = (msg: ChatMessage) => {
    if (msg.deleted || msg.senderId !== currentUid) return;
    setReplyingTo(null);
    setEditingMsg(msg);
    setDraft(msg.text);
  };

  const handleDelete = async (msg: ChatMessage) => {
    if (msg.deleted || msg.senderId !== currentUid) return;
    setActionError(null);
    try {
      const isLatest =
        messages.length > 0 && messages[messages.length - 1].messageId === msg.messageId;
      await deleteOwnMessage({
        chatId: chat.chatId,
        messageId: msg.messageId,
        isLatestMessage: isLatest,
      });
      if (editingMsg?.messageId === msg.messageId) {
        setEditingMsg(null);
        setDraft('');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  return (
    <div className="nx-conversation-wrap">
      <section className="nx-conversation-main" aria-label={`Conversation with ${peerDisplayName}`}>
        {/* Conversation Header */}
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
              name={peerDisplayName}
              photoUrl={peer?.photoUrl}
              size="md"
              online={Boolean(peer?.isOnline)}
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
                {peerDisplayName}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: peer?.isOnline ? 'var(--nx-online)' : 'var(--nx-text-secondary)',
                }}
              >
                {peerHandle}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="nx-icon-btn"
            title="Toggle contact details"
            aria-label="Toggle contact details"
            onClick={() => setShowInspector((prev) => !prev)}
            style={{
              backgroundColor: showInspector ? 'var(--nx-brand-container)' : undefined,
              color: showInspector ? 'var(--nx-brand)' : undefined,
            }}
          >
            <PanelRight size={18} />
          </button>
        </header>

        {/* Scrollable Message Timeline with Pagination */}
        <div className="nx-messages-scroll">
          {hasMore ? (
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>
              <Button
                variant="secondary"
                size="sm"
                disabled={loadingOlder}
                onClick={loadOlder}
              >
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
                Say hello to {peerDisplayName}
              </div>
              <div style={{ fontSize: 13 }}>
                Messages sync in real time across Web and Android via Cloud Firestore.
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.senderId === currentUid;
              const senderLabel = isMe ? 'You' : peerDisplayName;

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
                      maxWidth: 'min(76%, 540px)',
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
                    {/* Quoted Reply Preview */}
                    {msg.replyTo && !msg.deleted && (
                      <div
                        style={{
                          padding: '6px 10px',
                          marginBottom: 8,
                          borderRadius: 'var(--nx-radius-sm)',
                          borderLeft: `3px solid ${isMe ? 'rgba(255,255,255,0.75)' : 'var(--nx-brand)'}`,
                          backgroundColor: isMe
                            ? 'rgba(0,0,0,0.16)'
                            : 'var(--nx-bg-elevated)',
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700, opacity: 0.95 }}>
                          {msg.replyTo.senderName}
                        </div>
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
                      <span>{msg.text}</span>
                    )}
                  </div>

                  {/* Timestamp + Edited Marker + Authorized Actions */}
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 11,
                      color: 'var(--nx-text-muted)',
                      padding: '0 4px',
                    }}
                  >
                    <span>
                      {formatMessageTime(msg.createdAt)}
                      {msg.editedAt && !msg.deleted ? ' · edited' : ''}
                    </span>

                    {!msg.deleted && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => handleStartReply(msg)}
                          aria-label={`Reply to ${senderLabel}`}
                          title="Reply"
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

                        {isMe && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(msg)}
                              aria-label="Edit message"
                              title="Edit"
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
                            <button
                              type="button"
                              onClick={() => handleDelete(msg)}
                              aria-label="Delete message"
                              title="Delete"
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
                          </>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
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

          <form className="nx-composer-pill" onSubmit={handleSubmit}>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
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
              disabled={sending || !draft.trim()}
              aria-label={editingMsg ? 'Save edited message' : 'Send message'}
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                backgroundColor: 'var(--nx-brand)',
                color: '#FFFFFF',
                opacity: sending || !draft.trim() ? 0.55 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {editingMsg ? <Check size={17} /> : <Send size={16} />}
            </button>
          </form>
        </div>
      </section>

      {showInspector && (
        <aside className="nx-inspector" aria-label="Contact details">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <Avatar
              name={peerDisplayName}
              photoUrl={peer?.photoUrl}
              size="xl"
              online={Boolean(peer?.isOnline)}
              ringColor="var(--nx-bg-sidebar)"
            />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 17, color: 'var(--nx-text-primary)' }}>
                {peerDisplayName}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
                {peerHandle}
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

          <div style={{ fontSize: 11.5, color: 'var(--nx-text-muted)', wordBreak: 'break-all' }}>
            Chat ID: <code>{chat.chatId}</code>
          </div>
        </aside>
      )}
    </div>
  );
};
