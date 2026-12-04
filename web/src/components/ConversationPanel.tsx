import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  FileText,
  Info,
  Mic,
  MoreHorizontal,
  PanelRight,
  Paperclip,
  Phone,
  Play,
  Search,
  Send,
  Shield,
  Smile,
  Trash2,
  UserX,
  Video,
} from 'lucide-react';
import { Avatar, Badge, PhaseBanner } from '../design-system/components';
import type { PreviewChat } from '../data/uiPreviewData';

interface ConversationPanelProps {
  chat: PreviewChat;
  onBackMobile: () => void;
}

export const ConversationPanel: React.FC<ConversationPanelProps> = ({
  chat,
  onBackMobile,
}) => {
  const [draft, setDraft] = useState('');
  const [showInspector, setShowInspector] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);

  const handleAttemptSend = (event: React.FormEvent) => {
    event.preventDefault();
    setComposerNotice(
      'Phase 1 UI Preview only — messages are not sent or stored yet. Live Firestore messaging will be enabled in Phase 2.',
    );
  };

  return (
    <div className="nx-conversation-wrap">
      <section className="nx-conversation-main" aria-label={`Conversation with ${chat.name}`}>
        {/* Top Bar */}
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
              name={chat.name}
              size="md"
              online={chat.online}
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
                {chat.name}
              </div>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: chat.online ? 'var(--nx-online)' : 'var(--nx-text-secondary)',
                }}
              >
                {chat.statusLabel}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button
              type="button"
              className="nx-icon-btn"
              title="Voice call (planned)"
              aria-label="Voice call"
              onClick={() =>
                setComposerNotice('Voice & video calling UI is a Phase 1 placeholder.')
              }
            >
              <Phone size={18} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              title="Video call (planned)"
              aria-label="Video call"
              onClick={() =>
                setComposerNotice('Voice & video calling UI is a Phase 1 placeholder.')
              }
            >
              <Video size={18} />
            </button>
            <button
              type="button"
              className="nx-icon-btn"
              title="Toggle contact details panel"
              aria-label="Toggle contact details panel"
              onClick={() => setShowInspector((prev) => !prev)}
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
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 4 }}>
            <Badge variant="subtle">Today · UI Layout Preview</Badge>
          </div>

          {chat.messages.map((msg) => {
            const isMe = msg.sender === 'me';
            return (
              <div
                key={msg.id}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: isMe ? 'flex-end' : 'flex-start',
                  gap: 4,
                }}
              >
                {msg.senderName && !isMe && (
                  <span
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: 'var(--nx-brand)',
                      marginLeft: 6,
                    }}
                  >
                    {msg.senderName}
                  </span>
                )}

                {msg.kind === 'voice' ? (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 14px',
                      borderRadius: '18px 18px 18px 5px',
                      backgroundColor: 'var(--nx-bubble-in)',
                      color: 'var(--nx-bubble-in-text)',
                      minWidth: 220,
                    }}
                  >
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: '50%',
                        backgroundColor: 'var(--nx-brand)',
                        color: '#FFFFFF',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Play size={13} fill="#FFFFFF" />
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 3, flex: 1 }}>
                      {[10, 18, 24, 14, 22, 16, 26, 14, 19, 12, 20, 10].map((h, i) => (
                        <span
                          key={i}
                          style={{
                            width: 3,
                            height: h,
                            borderRadius: 3,
                            backgroundColor: i < 5 ? 'var(--nx-brand)' : 'var(--nx-text-muted)',
                          }}
                        />
                      ))}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                      {msg.voiceDuration}
                    </span>
                  </div>
                ) : msg.kind === 'design-card' ? (
                  <div
                    style={{
                      maxWidth: 320,
                      borderRadius: '18px 18px 5px 18px',
                      overflow: 'hidden',
                      border: '1px solid var(--nx-border)',
                      backgroundColor: 'var(--nx-bg-panel)',
                      boxShadow: 'var(--nx-shadow-sm)',
                    }}
                  >
                    <div
                      style={{
                        height: 112,
                        background:
                          'linear-gradient(135deg, rgba(26,107,255,0.92), rgba(14,22,40,0.95))',
                        padding: 16,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        color: '#FFFFFF',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: '0.06em',
                          opacity: 0.85,
                        }}
                      >
                        SHARED ATTACHMENT PREVIEW
                      </span>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            backgroundColor: '#FFFFFF',
                          }}
                        />
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            backgroundColor: '#1A6BFF',
                            border: '1px solid rgba(255,255,255,0.4)',
                          }}
                        />
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            backgroundColor: '#0B1120',
                            border: '1px solid rgba(255,255,255,0.3)',
                          }}
                        />
                        <span
                          style={{
                            width: 24,
                            height: 24,
                            borderRadius: 6,
                            backgroundColor: '#16C47F',
                          }}
                        />
                      </div>
                    </div>
                    <div
                      style={{
                        padding: '10px 14px',
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--nx-text-primary)',
                      }}
                    >
                      {msg.text}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      maxWidth: 'min(74%, 520px)',
                      padding: '10px 15px',
                      borderRadius: isMe ? '18px 18px 5px 18px' : '18px 18px 18px 5px',
                      backgroundColor: isMe ? 'var(--nx-bubble-out)' : 'var(--nx-bubble-in)',
                      color: isMe ? 'var(--nx-bubble-out-text)' : 'var(--nx-bubble-in-text)',
                      fontSize: 14,
                      lineHeight: 1.48,
                    }}
                  >
                    {msg.text}
                  </div>
                )}

                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    color: 'var(--nx-text-muted)',
                    padding: '0 4px',
                  }}
                >
                  <span>{msg.time}</span>
                  {isMe && msg.read && (
                    <CheckCheck size={14} style={{ color: 'var(--nx-brand)' }} />
                  )}
                </div>
              </div>
            );
          })}

          {chat.typing && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <div
                style={{
                  padding: '9px 14px',
                  borderRadius: '18px 18px 18px 5px',
                  backgroundColor: 'var(--nx-bubble-in)',
                  color: 'var(--nx-text-secondary)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  letterSpacing: '0.18em',
                }}
                aria-label={`${chat.name} typing indicator preview`}
              >
                •••
              </div>
            </div>
          )}
        </div>

        {/* Honest Phase 1 Composer Notice + Floating Pill Composer */}
        <div className="nx-composer-area">
          {composerNotice && (
            <div style={{ marginBottom: 10 }}>
              <PhaseBanner message={composerNotice} />
            </div>
          )}

          <form className="nx-composer-pill" onSubmit={handleAttemptSend}>
            <button
              type="button"
              className="nx-icon-btn"
              style={{ width: 32, height: 32 }}
              aria-label="Emoji picker placeholder"
              onClick={() =>
                setComposerNotice('Emoji & media attachments connect in Phase 2.')
              }
            >
              <Smile size={18} />
            </button>

            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Type a message... (Phase 1 UI preview)"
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
              type="button"
              className="nx-icon-btn"
              style={{ width: 32, height: 32 }}
              aria-label="Attach file placeholder"
              onClick={() =>
                setComposerNotice('Media & document attachments connect in Phase 2.')
              }
            >
              <Paperclip size={18} />
            </button>

            <button
              type="button"
              className="nx-icon-btn"
              style={{ width: 32, height: 32 }}
              aria-label="Voice message placeholder"
              onClick={() =>
                setComposerNotice('Voice note recording connects in Phase 2.')
              }
            >
              <Mic size={18} />
            </button>

            <button
              type="submit"
              aria-label="Send message (Phase 1 preview)"
              title="Live sending starts in Phase 2"
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                backgroundColor: 'var(--nx-brand)',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Send size={16} />
            </button>
          </form>
        </div>
      </section>

      {/* Optional Toggleable Contact Details Drawer */}
      {showInspector && (
        <aside className="nx-inspector" aria-label="Contact details">
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
            <Avatar name={chat.name} size="xl" online={chat.online} ringColor="var(--nx-bg-sidebar)" />
            <div style={{ textAlign: 'center' }}>
              <div style={{ fontWeight: 700, fontSize: 17, color: 'var(--nx-text-primary)' }}>
                {chat.name}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
                {chat.handle} · {chat.statusLabel}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              {[
                { Icon: Bell, label: 'Mute' },
                { Icon: Search, label: 'Search' },
                { Icon: MoreHorizontal, label: 'More' },
              ].map(({ Icon, label }) => (
                <button
                  key={label}
                  type="button"
                  className="nx-icon-btn"
                  title={label}
                  style={{ backgroundColor: 'var(--nx-bg-elevated)' }}
                >
                  <Icon size={17} />
                </button>
              ))}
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
            {chat.bio}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--nx-text-secondary)' }}>
              SHARED MEDIA (PREVIEW)
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
              }}
            >
              {[
                'linear-gradient(135deg,#2563EB,#1E3A8A)',
                'linear-gradient(135deg,#0EA5E9,#0369A1)',
                'linear-gradient(135deg,#10B981,#047857)',
                'linear-gradient(135deg,#6366F1,#3730A3)',
                'linear-gradient(135deg,#F59E0B,#B45309)',
                'linear-gradient(135deg,#EC4899,#9D174D)',
              ].map((bg, idx) => (
                <div
                  key={idx}
                  style={{
                    aspectRatio: '1 / 1',
                    borderRadius: 'var(--nx-radius-sm)',
                    background: bg,
                    opacity: 0.9,
                  }}
                />
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {[
              { Icon: Shield, label: 'Privacy & Support', danger: false },
              { Icon: FileText, label: 'Shared Files', danger: false },
              { Icon: UserX, label: `Block ${chat.name.split(' ')[0]}`, danger: true },
              { Icon: Trash2, label: 'Delete Chat', danger: true },
            ].map(({ Icon, label, danger }) => (
              <button
                key={label}
                type="button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  height: 40,
                  padding: '0 10px',
                  borderRadius: 'var(--nx-radius-sm)',
                  border: 'none',
                  background: 'transparent',
                  color: danger ? 'var(--nx-danger)' : 'var(--nx-text-primary)',
                  fontSize: 13.5,
                  fontWeight: 500,
                  textAlign: 'left',
                }}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
        </aside>
      )}
    </div>
  );
};
