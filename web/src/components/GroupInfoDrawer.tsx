import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  BellOff,
  Camera,
  CheckCircle2,
  LogOut,
  Pin,
  Search,
  Shield,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import {
  addGroupMembers,
  leaveGroupChat,
  removeGroupMember,
  searchUsersByUsername,
  setGroupAdminRole,
  updateGroupDetails,
} from '../firebase/chatService';
import type {
  ChatDocument,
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
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleLeaveGroup = async () => {
    setFeedback(null);
    try {
      await leaveGroupChat(chat.chatId, currentUid);
      onLeftGroup();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to leave group.' });
    }
  };

  return (
    <aside className="nx-inspector" aria-label="Group information">
      {/* Group Hero */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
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

      {/* Leave Group */}
      <Button
        variant="danger"
        fullWidth
        leftIcon={<LogOut size={15} />}
        onClick={handleLeaveGroup}
      >
        Leave Group
      </Button>
    </aside>
  );
};
