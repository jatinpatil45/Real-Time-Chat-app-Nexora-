import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BellOff,
  Camera,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  LogOut,
  Pin,
  Search,
  Shield,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import {
  MediaLinksDocsPreviewCard,
  type MediaGalleryTab,
} from './ChatMediaGallery';
import {
  addGroupMembers,
  leaveGroupChat,
  removeGroupMember,
  searchUsersByUsername,
  setGroupAdminRole,
  updateGroupDetails,
} from '../firebase/chatService';
import { timestampToMillis } from '../firebase/formatTime';
import { resolveWallpaperAppearance } from '../firebase/wallpapers';
import type {
  ChatDocument,
  ChatMessage,
  ComputedPresence,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

interface GroupInfoDrawerProps {
  currentUid: string;
  chat: ChatDocument;
  peersByUid: Record<string, UserProfile>;
  presenceByUid: Record<string, ComputedPresence>;
  prefs: UserChatPrefs | undefined;
  onBack: () => void;
  onOpenWallpaper: () => void;
  onOpenMediaGallery: (initialTab?: MediaGalleryTab) => void;
  onQuickViewMedia: (msg: ChatMessage) => void;
  onOpenSearch: () => void;
  onExportChat: () => void;
  onClearChat: () => Promise<void>;
  onTogglePin: () => void;
  onToggleMute: () => void;
  onToggleArchive: () => void;
  onLeftGroup: () => void;
}

export const GroupInfoDrawer: React.FC<GroupInfoDrawerProps> = ({
  currentUid,
  chat,
  peersByUid,
  presenceByUid,
  prefs,
  onBack,
  onOpenWallpaper,
  onOpenMediaGallery,
  onQuickViewMedia,
  onOpenSearch,
  onExportChat,
  onClearChat,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onLeftGroup,
}) => {
  const isAdmin = (chat.adminIds ?? []).includes(currentUid);
  const [name, setName] = useState(chat.name ?? '');
  const [description, setDescription] = useState(chat.description ?? '');
  const [saving, setSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [addQuery, setAddQuery] = useState('');
  const [candidates, setCandidates] = useState<UserProfile[]>([]);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<null | 'clear' | 'leave'>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const clearedAtMs = timestampToMillis(prefs?.clearedAt);
  const wallpaperInfo = resolveWallpaperAppearance(prefs);

  useEffect(() => {
    setName(chat.name ?? '');
    setDescription(chat.description ?? '');
  }, [chat.chatId, chat.name, chat.description]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchUsersByUsername(addQuery, currentUid);
        if (!cancelled) {
          setCandidates(list.filter((u) => !chat.members.includes(u.uid)));
        }
      } catch {
        // Ignore transient search error
      }
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [addQuery, chat.members, currentUid, isAdmin]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateGroupDetails({ chatId: chat.chatId, name, description });
      setFeedback({ kind: 'ok', text: 'Group info updated.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Unable to update group.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleGroupAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isAdmin) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateGroupDetails({
        chatId: chat.chatId,
        name: chat.name ?? name,
        description: chat.description ?? description,
        avatarFile: file,
        onProgress: (p) => setUploadPct(p),
      });
      setFeedback({ kind: 'ok', text: 'Group image updated.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Group image upload failed.',
      });
    } finally {
      setSaving(false);
      setUploadPct(null);
    }
  };

  const handleAddMember = async (targetUid: string) => {
    setFeedback(null);
    try {
      await addGroupMembers(chat.chatId, [targetUid]);
      setFeedback({ kind: 'ok', text: 'Member added to group.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to add member.' });
    }
  };

  const handleRemoveMember = async (targetUid: string) => {
    setFeedback(null);
    try {
      await removeGroupMember(chat.chatId, targetUid);
      setFeedback({ kind: 'ok', text: 'Member removed.' });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to remove.' });
    }
  };

  const handleToggleAdmin = async (targetUid: string, currentlyAdmin: boolean) => {
    setFeedback(null);
    try {
      await setGroupAdminRole(chat.chatId, targetUid, !currentlyAdmin);
      setFeedback({
        kind: 'ok',
        text: currentlyAdmin ? 'Admin role removed.' : 'Promoted to group admin.',
      });
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Role update failed.' });
    }
  };

  const handleConfirmedAction = async () => {
    setFeedback(null);
    try {
      if (confirmAction === 'clear') {
        await onClearChat();
        setFeedback({ kind: 'ok', text: 'Chat history cleared for your account.' });
        setConfirmAction(null);
      } else if (confirmAction === 'leave') {
        await leaveGroupChat(chat.chatId, currentUid);
        setConfirmAction(null);
        onLeftGroup();
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Action failed.' });
    }
  };

  return (
    <section className="nx-subview-panel" aria-label="Group information">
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
            Group Info
          </h2>
        </div>
      </header>

      <div className="nx-subview-body">
        {/* Group Hero */}
        <div
          className="nx-info-card"
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '20px 16px' }}
        >
        <Avatar
          name={chat.name || 'Group'}
          photoUrl={chat.photoUrl}
          size="xl"
          ringColor="var(--nx-bg-sidebar)"
        />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: 17 }}>{chat.name}</div>
          <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
            Group · {chat.members.length} members
          </div>
        </div>

        {isAdmin && (
          <>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleGroupAvatarChange}
              style={{ display: 'none' }}
              aria-label="Upload group avatar"
            />
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              leftIcon={<Camera size={14} />}
              onClick={() => avatarInputRef.current?.click()}
            >
              {uploadPct !== null ? `Uploading ${uploadPct}%` : 'Change Group Photo'}
            </Button>
          </>
        )}

        {/* Quick Pin / Mute / Archive controls */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button
            variant={prefs?.pinned ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<Pin size={13} />}
            onClick={onTogglePin}
          >
            {prefs?.pinned ? 'Pinned' : 'Pin'}
          </Button>
          <Button
            variant={prefs?.muted ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<BellOff size={13} />}
            onClick={onToggleMute}
          >
            {prefs?.muted ? 'Muted' : 'Mute'}
          </Button>
          <Button
            variant={prefs?.archived ? 'primary' : 'secondary'}
            size="sm"
            leftIcon={<Archive size={13} />}
            onClick={onToggleArchive}
          >
            {prefs?.archived ? 'Archived' : 'Archive'}
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === 'err' ? 'alert' : 'status'}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 'var(--nx-radius-md)',
            backgroundColor:
              feedback.kind === 'err' ? 'var(--nx-danger-bg)' : 'rgba(22, 196, 127, 0.14)',
            color: feedback.kind === 'err' ? 'var(--nx-danger)' : 'var(--nx-online)',
            fontSize: 12,
          }}
        >
          {feedback.kind === 'err' ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Media, Links and Docs Preview */}
      <MediaLinksDocsPreviewCard
        chatId={chat.chatId}
        clearedAtMs={clearedAtMs}
        onOpenGallery={onOpenMediaGallery}
        onQuickViewMedia={onQuickViewMedia}
      />

      {/* Chat Customization & Tools */}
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
        <button type="button" className="nx-info-row" onClick={onOpenSearch}>
          <span className="nx-info-row-left">
            <Search size={18} style={{ color: 'var(--nx-text-secondary)' }} />
            <span>
              <div className="nx-info-row-title">Search in Conversation</div>
              <div className="nx-info-row-sub">Find messages in this group</div>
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
      </div>

      {/* Admin Edit Group Name & Description */}
      {isAdmin ? (
        <form onSubmit={handleSaveDetails} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Input
            label="Group Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Group description..."
          />
          <Button type="submit" variant="primary" size="sm" disabled={saving}>
            {saving ? 'Saving...' : 'Save Group Info'}
          </Button>
        </form>
      ) : (
        chat.description && (
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor: 'var(--nx-bg-elevated)',
              fontSize: 12.5,
              color: 'var(--nx-text-secondary)',
            }}
          >
            {chat.description}
          </div>
        )
      )}

      {/* Admin Add Member Search */}
      {isAdmin && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--nx-text-secondary)' }}>
            ADD MEMBERS
          </div>
          <Input
            pill
            placeholder="Search @username to add..."
            value={addQuery}
            onChange={(e) => setAddQuery(e.target.value)}
            leadingIcon={<Search size={14} />}
          />
          {candidates.slice(0, 5).map((u) => (
            <div
              key={u.uid}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '6px 8px',
                borderRadius: 'var(--nx-radius-sm)',
                backgroundColor: 'var(--nx-bg-elevated)',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>{u.displayName}</div>
                <div style={{ fontSize: 11, color: 'var(--nx-text-secondary)' }}>@{u.username}</div>
              </div>
              <Button
                variant="primary"
                size="sm"
                leftIcon={<UserPlus size={13} />}
                onClick={() => handleAddMember(u.uid)}
              >
                Add
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Group Member List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--nx-text-secondary)' }}>
          MEMBERS ({chat.members.length})
        </div>
        {chat.members.map((uid) => {
          const isMe = uid === currentUid;
          const memberProfile = peersByUid[uid];
          const memberAdmin = (chat.adminIds ?? []).includes(uid);
          const isOnline = isMe ? true : Boolean(presenceByUid[uid]?.isOnline);
          const label = isMe ? 'You' : memberProfile?.displayName || uid.slice(0, 8);

          return (
            <div
              key={uid}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '8px 10px',
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-bg-elevated)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Avatar
                  name={label}
                  photoUrl={memberProfile?.photoUrl}
                  size="sm"
                  online={isOnline}
                  ringColor="var(--nx-bg-elevated)"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{label}</div>
                  {memberProfile?.username && (
                    <div style={{ fontSize: 11, color: 'var(--nx-text-secondary)' }}>
                      @{memberProfile.username}
                    </div>
                  )}
                </div>
                {memberAdmin && <Badge variant="subtle">Admin</Badge>}
              </div>

              {isAdmin && !isMe && (
                <div style={{ display: 'flex', gap: 6 }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Shield size={12} />}
                    onClick={() => handleToggleAdmin(uid, memberAdmin)}
                    style={{ flex: 1, height: 28, fontSize: 11.5 }}
                  >
                    {memberAdmin ? 'Demote' : 'Make Admin'}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    leftIcon={<UserMinus size={12} />}
                    onClick={() => handleRemoveMember(uid)}
                    style={{ height: 28, fontSize: 11.5 }}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Leave Group (Confirmation-Guarded) */}
      <Button
        variant="danger"
        fullWidth
        leftIcon={<LogOut size={15} />}
        onClick={() => setConfirmAction('leave')}
      >
        Leave Group
      </Button>
      </div>

      {confirmAction && (
        <div
          className="nx-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setConfirmAction(null)}
        >
          <div className="nx-modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
              {confirmAction === 'clear' ? 'Clear this group chat?' : `Leave "${chat.name}"?`}
            </h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--nx-text-secondary)', lineHeight: 1.5 }}>
              {confirmAction === 'clear'
                ? 'Messages before now will be hidden only for your account. Other members keep their chat history.'
                : 'You will stop receiving messages from this group unless an admin adds you back.'}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button variant="secondary" size="sm" onClick={() => setConfirmAction(null)}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={handleConfirmedAction}>
                {confirmAction === 'clear' ? 'Clear Chat' : 'Leave Group'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
