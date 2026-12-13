import React, { useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Flag,
  Image as ImageIcon,
  Info,
  Pin,
  Search,
  Share2,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { Avatar, Button } from '../design-system/components';
import {
  MediaLinksDocsPreviewCard,
  type MediaGalleryTab,
} from './ChatMediaGallery';
import { formatLastSeen, timestampToMillis } from '../firebase/formatTime';
import { resolveWallpaperAppearance } from '../firebase/wallpapers';
import type {
  ChatMessage,
  ComputedPresence,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

interface ChatInfoPanelProps {
  chatId: string;
  peer: UserProfile | null;
  peerUid: string;
  peerPresence: ComputedPresence | undefined;
  chatPrefs: UserChatPrefs | undefined;
  isBlocked: boolean;
  onBack: () => void;
  onOpenWallpaper: () => void;
  onOpenMediaGallery: (initialTab?: MediaGalleryTab) => void;
  onQuickViewMedia: (msg: ChatMessage) => void;
  onOpenSearch: () => void;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onToggleArchive: () => void;
  onExportChat: () => void;
  onClearChat: () => Promise<void>;
  onToggleBlock: () => Promise<void>;
  onReportUser: (reason: string) => Promise<void>;
  onShareContactExplicit: () => Promise<void>;
}

/**
 * Strictly READ-ONLY Contact / User Profile screen.
 * Opening this panel NEVER sends messages, modifies chat metadata, or alters unread counts.
 * All destructive or messaging actions require explicit user click + confirmation.
 */
export const ChatInfoPanel: React.FC<ChatInfoPanelProps> = ({
  chatId,
  peer,
  peerUid,
  peerPresence,
  chatPrefs,
  isBlocked,
  onBack,
  onOpenWallpaper,
  onOpenMediaGallery,
  onQuickViewMedia,
  onOpenSearch,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onExportChat,
  onClearChat,
  onToggleBlock,
  onReportUser,
  onShareContactExplicit,
}) => {
  const [confirmAction, setConfirmAction] = useState<
    null | 'clear' | 'block' | 'report' | 'share_contact'
  >(null);
  const [reportReason, setReportReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarPreviewOpen, setAvatarPreviewOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const displayName = peer?.displayName || 'NEXORA User';
  const username = peer?.username ? `@${peer.username}` : '';
  const visibility = peer?.settings?.lastSeenVisibility ?? 'everyone';
  const canShowPresence = visibility !== 'nobody' && !isBlocked;

  const presenceLine = (() => {
    if (!canShowPresence) {
      return isBlocked ? 'Blocked contact' : 'Last seen hidden';
    }
    if (peerPresence?.isOnline) {
      return 'Online';
    }
    return formatLastSeen(peerPresence?.lastSeen ?? timestampToMillis(peer?.lastSeen));
  })();

  const clearedAtMs = timestampToMillis(chatPrefs?.clearedAt);
  const wallpaperInfo = resolveWallpaperAppearance(chatPrefs);

  const runConfirmed = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (confirmAction === 'clear') {
        await onClearChat();
        setFeedback({ kind: 'ok', text: 'Chat history cleared for your account.' });
        setConfirmAction(null);
      } else if (confirmAction === 'block') {
        await onToggleBlock();
        setFeedback({
          kind: 'ok',
          text: isBlocked ? `Unblocked ${displayName}.` : `Blocked ${displayName}.`,
        });
        setConfirmAction(null);
      } else if (confirmAction === 'report') {
        await onReportUser(reportReason);
        setReportReason('');
        setFeedback({ kind: 'ok', text: 'Report submitted securely. Thank you.' });
        setConfirmAction(null);
      } else if (confirmAction === 'share_contact') {
        await onShareContactExplicit();
        setFeedback({ kind: 'ok', text: 'Contact details shared in conversation.' });
        setConfirmAction(null);
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Action failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="nx-subview-panel" aria-label="Contact Information">
      <header className="nx-subview-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={onBack}
            aria-label="Back to conversation"
          >
            <ArrowLeft size={20} />
          </button>
          <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, color: 'var(--nx-text-primary)' }}>
            Contact Info
          </h2>
        </div>
      </header>

      <div className="nx-subview-body">
        {feedback && (
          <div
            role={feedback.kind === 'err' ? 'alert' : 'status'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor:
                feedback.kind === 'err' ? 'var(--nx-danger-bg)' : 'rgba(22, 196, 127, 0.14)',
              color: feedback.kind === 'err' ? 'var(--nx-danger)' : 'var(--nx-online)',
              fontSize: 13,
            }}
          >
            {feedback.kind === 'err' ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Hero Profile Card */}
        <div
          className="nx-info-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            textAlign: 'center',
            padding: '22px 18px',
          }}
        >
          <button
            type="button"
            onClick={() => peer?.photoUrl && setAvatarPreviewOpen(true)}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: peer?.photoUrl ? 'pointer' : 'default',
              borderRadius: '50%',
            }}
            aria-label={peer?.photoUrl ? 'View full profile picture' : displayName}
          >
            <Avatar
              name={displayName}
              photoUrl={peer?.photoUrl}
              size="xl"
              online={canShowPresence && Boolean(peerPresence?.isOnline)}
              ringColor="var(--nx-bg-panel)"
            />
          </button>

          <div>
            <div style={{ fontWeight: 700, fontSize: 20, color: 'var(--nx-text-primary)' }}>
              {displayName}
            </div>
            {username && (
              <div style={{ fontSize: 13.5, color: 'var(--nx-brand)', fontWeight: 600, marginTop: 2 }}>
                {username}
              </div>
            )}
            <div
              style={{
                fontSize: 12.5,
                marginTop: 4,
                color:
                  canShowPresence && peerPresence?.isOnline
                    ? 'var(--nx-online)'
                    : 'var(--nx-text-secondary)',
              }}
            >
              {presenceLine}
            </div>
          </div>

          {/* Quick Actions Bar */}
          <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Button variant="secondary" size="sm" leftIcon={<Search size={14} />} onClick={onOpenSearch}>
              Search
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ImageIcon size={14} />}
              onClick={onOpenWallpaper}
            >
              Wallpaper
            </Button>
            <Button
              variant={chatPrefs?.muted ? 'primary' : 'secondary'}
              size="sm"
              leftIcon={chatPrefs?.muted ? <BellOff size={14} /> : <Bell size={14} />}
              onClick={onToggleMute}
            >
              {chatPrefs?.muted ? 'Muted' : 'Mute'}
            </Button>
          </div>
        </div>

        {/* About / Bio */}
        <div className="nx-info-card">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--nx-text-secondary)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBottom: 6,
            }}
          >
            <Info size={13} /> About
          </div>
          <div style={{ fontSize: 14, color: 'var(--nx-text-primary)', lineHeight: 1.5 }}>
            {peer?.bio || 'Hey there! I am using NEXORA.'}
          </div>
        </div>

        {/* WhatsApp-Inspired Media, Links and Docs Preview Section */}
        <MediaLinksDocsPreviewCard
          chatId={chatId}
          clearedAtMs={clearedAtMs}
          onOpenGallery={onOpenMediaGallery}
          onQuickViewMedia={onQuickViewMedia}
        />

        {/* Chat Customization & Settings List */}
        <div className="nx-info-card" style={{ padding: 6 }}>
          <button type="button" className="nx-info-row" onClick={onOpenWallpaper}>
            <span className="nx-info-row-left">
              <ImageIcon size={18} style={{ color: 'var(--nx-brand)' }} />
              <span>
                <div className="nx-info-row-title">Chat Wallpaper</div>
                <div className="nx-info-row-sub">{wallpaperInfo.label}</div>
              </span>
            </span>
          </button>

          <button type="button" className="nx-info-row" onClick={onToggleMute}>
            <span className="nx-info-row-left">
              {chatPrefs?.muted ? (
                <BellOff size={18} style={{ color: 'var(--nx-brand)' }} />
              ) : (
                <Bell size={18} style={{ color: 'var(--nx-text-secondary)' }} />
              )}
              <span>
                <div className="nx-info-row-title">Notifications</div>
                <div className="nx-info-row-sub">
                  {chatPrefs?.muted ? 'Muted for this conversation' : 'Enabled for this conversation'}
                </div>
              </span>
            </span>
          </button>

          <button type="button" className="nx-info-row" onClick={onOpenSearch}>
            <span className="nx-info-row-left">
              <Search size={18} style={{ color: 'var(--nx-text-secondary)' }} />
              <span>
                <div className="nx-info-row-title">Search in Conversation</div>
                <div className="nx-info-row-sub">Find messages quickly</div>
              </span>
            </span>
          </button>

          <button type="button" className="nx-info-row" onClick={onTogglePin}>
            <span className="nx-info-row-left">
              <Pin
                size={18}
                style={{ color: chatPrefs?.pinned ? 'var(--nx-brand)' : 'var(--nx-text-secondary)' }}
              />
              <span>
                <div className="nx-info-row-title">
                  {chatPrefs?.pinned ? 'Unpin Conversation' : 'Pin Conversation'}
                </div>
                <div className="nx-info-row-sub">Keep at top of your chat list</div>
              </span>
            </span>
          </button>

          <button type="button" className="nx-info-row" onClick={onToggleArchive}>
            <span className="nx-info-row-left">
              <Archive
                size={18}
                style={{
                  color: chatPrefs?.archived ? 'var(--nx-brand)' : 'var(--nx-text-secondary)',
                }}
              />
              <span>
                <div className="nx-info-row-title">
                  {chatPrefs?.archived ? 'Unarchive Conversation' : 'Archive Conversation'}
                </div>
                <div className="nx-info-row-sub">Move to archived chats folder</div>
              </span>
            </span>
          </button>

          <button type="button" className="nx-info-row" onClick={onExportChat}>
            <span className="nx-info-row-left">
              <Download size={18} style={{ color: 'var(--nx-text-secondary)' }} />
              <span>
                <div className="nx-info-row-title">Export Chat</div>
                <div className="nx-info-row-sub">Download readable text transcript</div>
              </span>
            </span>
          </button>

          <button
            type="button"
            className="nx-info-row"
            disabled={isBlocked}
            onClick={() => setConfirmAction('share_contact')}
          >
            <span className="nx-info-row-left">
              <Share2 size={18} style={{ color: 'var(--nx-text-secondary)' }} />
              <span>
                <div className="nx-info-row-title">Share Contact</div>
                <div className="nx-info-row-sub">Explicitly send contact handle in chat</div>
              </span>
            </span>
          </button>
        </div>

        {/* Destructive / Safety Controls (All Confirmation-Guarded) */}
        <div className="nx-info-card" style={{ padding: 6 }}>
          <button
            type="button"
            className="nx-info-row nx-info-row-danger"
            onClick={() => setConfirmAction('clear')}
          >
            <span className="nx-info-row-left">
              <Trash2 size={18} />
              <span>
                <div className="nx-info-row-title">Clear Chat</div>
                <div className="nx-info-row-sub">Clears message history only for you</div>
              </span>
            </span>
          </button>

          {peerUid && (
            <>
              <button
                type="button"
                className="nx-info-row nx-info-row-danger"
                onClick={() => setConfirmAction('block')}
              >
                <span className="nx-info-row-left">
                  {isBlocked ? <UserCheck size={18} /> : <UserX size={18} />}
                  <span>
                    <div className="nx-info-row-title">
                      {isBlocked ? `Unblock ${displayName}` : `Block ${displayName}`}
                    </div>
                    <div className="nx-info-row-sub">
                      {isBlocked
                        ? 'Allow messaging with this user again'
                        : 'Prevent this user from messaging you'}
                    </div>
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="nx-info-row nx-info-row-danger"
                onClick={() => setConfirmAction('report')}
              >
                <span className="nx-info-row-left">
                  <Flag size={18} />
                  <span>
                    <div className="nx-info-row-title">Report {displayName}</div>
                    <div className="nx-info-row-sub">Submit a private safety report</div>
                  </span>
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Full-Size Avatar Lightbox */}
      {avatarPreviewOpen && peer?.photoUrl && (
        <div
          className="nx-lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setAvatarPreviewOpen(false)}
        >
          <div className="nx-lightbox-topbar" onClick={(e) => e.stopPropagation()}>
            <span style={{ color: '#FFFFFF', fontWeight: 700 }}>{displayName}</span>
            <button
              type="button"
              className="nx-lightbox-btn"
              onClick={() => setAvatarPreviewOpen(false)}
              aria-label="Close photo"
            >
              <X size={19} />
            </button>
          </div>
          <div className="nx-lightbox-stage" onClick={(e) => e.stopPropagation()}>
            <img
              src={peer.photoUrl}
              alt={displayName}
              style={{ maxWidth: '88vw', maxHeight: '78vh', borderRadius: 14, objectFit: 'contain' }}
            />
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Destructive / Explicit Actions */}
      {confirmAction && (
        <div
          className="nx-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !busy && setConfirmAction(null)}
        >
          <div className="nx-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--nx-text-primary)' }}>
              {confirmAction === 'clear'
                ? 'Clear this chat?'
                : confirmAction === 'block'
                  ? isBlocked
                    ? `Unblock ${displayName}?`
                    : `Block ${displayName}?`
                  : confirmAction === 'report'
                    ? `Report ${displayName}`
                    : `Share ${displayName}'s contact?`}
            </h3>

            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--nx-text-secondary)', lineHeight: 1.5 }}>
              {confirmAction === 'clear'
                ? 'Messages before now will be hidden for your account across all your devices. The other participant will still see their copy.'
                : confirmAction === 'block'
                  ? isBlocked
                    ? `You and ${displayName} will be able to exchange messages again.`
                    : `Blocked contacts can no longer send you messages in this conversation.`
                  : confirmAction === 'report'
                    ? 'Tell us what happened. Your report is stored privately for moderation review.'
                    : `This will send ${displayName} (${username || peerUid}) as a text message in this conversation.`}
            </p>

            {confirmAction === 'report' && (
              <textarea
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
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
                  resize: 'vertical',
                }}
              />
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmAction(null)}
              >
                Cancel
              </Button>
              <Button
                variant={
                  confirmAction === 'share_contact' || (confirmAction === 'block' && isBlocked)
                    ? 'primary'
                    : 'danger'
                }
                size="sm"
                disabled={busy || (confirmAction === 'report' && reportReason.trim().length < 3)}
                onClick={runConfirmed}
              >
                {busy
                  ? 'Working...'
                  : confirmAction === 'clear'
                    ? 'Clear Chat'
                    : confirmAction === 'block'
                      ? isBlocked
                        ? 'Unblock'
                        : 'Block'
                      : confirmAction === 'report'
                        ? 'Submit Report'
                        : 'Send Contact'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
