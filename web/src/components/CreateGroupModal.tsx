import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  Pencil,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Avatar, Button, Input } from '../design-system/components';
import {
  createGroupChat,
  generatePendingGroupChatId,
  hasChatActivity,
  MAX_GROUP_MEMBERS,
  searchUsersByUsername,
} from '../firebase/chatService';
import { timestampToMillis } from '../firebase/formatTime';
import type { ChatDocument, ComputedPresence, UserProfile } from '../firebase/types';

type CreateGroupStep = 'select' | 'details';

interface CreateGroupModalProps {
  currentUid: string;
  chats?: ChatDocument[];
  peersByUid?: Record<string, UserProfile>;
  presenceByUid?: Record<string, ComputedPresence>;
  onClose: () => void;
  onCreated: (chatId: string) => void;
}

const MAX_SELECTABLE = MAX_GROUP_MEMBERS - 1; // Creator is automatically included

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  currentUid,
  chats = [],
  peersByUid = {},
  presenceByUid = {},
  onClose,
  onCreated,
}) => {
  const [step, setStep] = useState<CreateGroupStep>('select');

  // Step 1: Participant selection state (preserved across searches & step switches)
  const [searchQuery, setSearchQuery] = useState('');
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(true);
  const [selectedByUid, setSelectedByUid] = useState<Record<string, UserProfile>>({});

  // Step 2: Group details state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const submittingRef = useRef(false);
  const pendingChatIdRef = useRef<string>(generatePendingGroupChatId(currentUid));

  // Escape closes the modal (when not mid-upload)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [creating, onClose]);

  // Dynamic Firestore search by display name OR @username
  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchUsersByUsername(searchQuery, currentUid);
        if (!cancelled) {
          setDirectoryUsers(list);
        }
      } catch {
        // Keep previous results on transient network error
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, currentUid]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  // Build real contact buckets from user's actual Firebase chats + registered users directory
  // Privacy: never matches or exposes email or phone numbers.
  const { frequentUsers, contactUsers, allOtherUsers } = useMemo(() => {
    const normalized = searchQuery.trim().replace(/^@/, '').toLowerCase();
    const matchesQuery = (u: UserProfile): boolean => {
      if (!normalized) return true;
      const d = (u.displayName || '').toLowerCase();
      const un = (u.usernameLower || u.username || '').toLowerCase();
      return d.includes(normalized) || un.includes(normalized);
    };

    // Rank real peers from user's recent chats with actual activity (sorted by latest activity)
    const recencyByUid = new Map<string, number>();
    for (const chat of chats) {
      if (!hasChatActivity(chat)) continue;
      const ts = timestampToMillis(chat.lastMessageAt) ?? timestampToMillis(chat.updatedAt) ?? 0;
      for (const uid of chat.members) {
        if (uid === currentUid) continue;
        const prev = recencyByUid.get(uid) ?? -1;
        if (ts > prev) recencyByUid.set(uid, ts);
      }
    }

    // Build combined lookup of real user profiles (excluding currentUid)
    const profileMap = new Map<string, UserProfile>();
    for (const u of directoryUsers) {
      if (u.uid && u.uid !== currentUid) profileMap.set(u.uid, u);
    }
    for (const [uid, u] of Object.entries(peersByUid)) {
      if (uid && uid !== currentUid && u) profileMap.set(uid, u);
    }

    const chattedUids = Array.from(recencyByUid.keys())
      .filter((uid) => profileMap.has(uid))
      .sort((a, b) => (recencyByUid.get(b) ?? 0) - (recencyByUid.get(a) ?? 0));

    const frequentSet = new Set<string>(chattedUids.slice(0, 6));
    const contactsSet = new Set<string>(chattedUids.slice(6));

    const frequent = chattedUids
      .slice(0, 6)
      .map((uid) => profileMap.get(uid)!)
      .filter(matchesQuery);

    const contacts = chattedUids
      .slice(6)
      .map((uid) => profileMap.get(uid)!)
      .filter(matchesQuery)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    const allOthers = Array.from(profileMap.values())
      .filter((u) => !frequentSet.has(u.uid) && !contactsSet.has(u.uid))
      .filter(matchesQuery)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));

    return {
      frequentUsers: frequent,
      contactUsers: contacts,
      allOtherUsers: allOthers,
    };
  }, [chats, currentUid, directoryUsers, peersByUid, searchQuery]);

  const selectedList = useMemo(() => Object.values(selectedByUid), [selectedByUid]);
  const selectedCount = selectedList.length;

  const isUserOnlineVisible = (u: UserProfile): boolean => {
    if (u.settings?.lastSeenVisibility === 'nobody') return false;
    return Boolean(presenceByUid[u.uid]?.isOnline ?? u.isOnline);
  };

  const toggleParticipant = (user: UserProfile) => {
    if (user.uid === currentUid) return;
    setError(null);
    setSelectedByUid((prev) => {
      if (prev[user.uid]) {
        const next = { ...prev };
        delete next[user.uid];
        return next;
      }
      if (Object.keys(prev).length >= MAX_SELECTABLE) {
        setError(`You can select up to ${MAX_SELECTABLE} participants.`);
        return prev;
      }
      return { ...prev, [user.uid]: user };
    });
  };

  const removeParticipant = (uid: string) => {
    setError(null);
    setSelectedByUid((prev) => {
      if (!prev[uid]) return prev;
      const next = { ...prev };
      delete next[uid];
      return next;
    });
  };

  const handleSelectImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Group image must be a JPEG, PNG, or WebP file.');
      return;
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      setError('Group image must be 5 MB or smaller.');
      return;
    }

    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleGoNext = () => {
    if (selectedCount === 0) {
      setError('Select at least one participant to continue.');
      return;
    }
    setError(null);
    setStep('details');
  };

  const handleCreateGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submittingRef.current || creating) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Group name is required.');
      return;
    }
    if (trimmedName.length > 100) {
      setError('Group name must be 100 characters or fewer.');
      return;
    }
    if (description.trim().length > 500) {
      setError('Group description must be 500 characters or fewer.');
      return;
    }
    if (selectedCount === 0) {
      setError('Select at least one participant.');
      return;
    }

    submittingRef.current = true;
    setCreating(true);
    setError(null);

    try {
      const chatId = await createGroupChat({
        creatorUid: currentUid,
        name: trimmedName,
        description,
        memberUids: selectedList.map((u) => u.uid),
        avatarFile,
        pendingChatId: pendingChatIdRef.current,
        onProgress: (pct) => setUploadProgress(pct),
      });
      onCreated(chatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
      setUploadProgress(null);
      submittingRef.current = false;
      setCreating(false);
    }
  };

  const renderUserRow = (user: UserProfile) => {
    const isSelected = Boolean(selectedByUid[user.uid]);
    const isOnline = isUserOnlineVisible(user);

    return (
      <button
        key={user.uid}
        type="button"
        className="nx-group-user-row"
        data-selected={isSelected}
        onClick={() => toggleParticipant(user)}
        aria-pressed={isSelected}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
          <Avatar
            name={user.displayName}
            photoUrl={user.photoUrl}
            size="md"
            online={isOnline}
            ringColor="var(--nx-bg-panel)"
          />
          <div style={{ minWidth: 0, textAlign: 'left' }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: 14.5,
                color: 'var(--nx-text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {user.displayName}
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
              @{user.username}
              {isOnline ? ' · Online' : ''}
            </div>
          </div>
        </div>

        <span
          className="nx-group-check-circle"
          data-selected={isSelected}
          aria-hidden="true"
        >
          {isSelected && <Check size={14} strokeWidth={3} />}
        </span>
      </button>
    );
  };

  const totalVisible = frequentUsers.length + contactUsers.length + allOtherUsers.length;

  return (
    <div
      className="nx-group-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={step === 'select' ? 'Select Group Participants' : 'Group Details'}
      onClick={() => !creating && onClose()}
    >
      <div className="nx-group-sheet" onClick={(e) => e.stopPropagation()}>
        {step === 'select' ? (
          <>
            {/* STEP 1: SELECT GROUP PARTICIPANTS */}
            <header className="nx-group-topbar">
              <button
                type="button"
                className="nx-icon-btn"
                onClick={onClose}
                aria-label="Back"
              >
                <ArrowLeft size={20} />
              </button>

              <div className="nx-group-search-pill">
                <Search size={16} style={{ color: 'var(--nx-text-muted)', flexShrink: 0 }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Name, number, @username, or group"
                  aria-label="Search participants by name or username"
                  autoFocus
                  className="nx-group-search-input"
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="nx-icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </header>

            {/* Selected Participants Strip (large circular avatars + overlapping X) */}
            {selectedCount > 0 && (
              <div className="nx-group-selected-tray" aria-label="Selected participants">
                <div className="nx-group-selected-scroll">
                  {selectedList.map((u) => (
                    <div key={u.uid} className="nx-group-selected-chip">
                      <div className="nx-group-selected-avatar-wrap">
                        <Avatar
                          name={u.displayName}
                          photoUrl={u.photoUrl}
                          size="lg"
                          ringColor="var(--nx-bg-panel)"
                        />
                        <button
                          type="button"
                          className="nx-group-selected-remove"
                          onClick={() => removeParticipant(u.uid)}
                          aria-label={`Remove ${u.displayName}`}
                          title={`Remove ${u.displayName}`}
                        >
                          <X size={12} strokeWidth={2.75} />
                        </button>
                      </div>
                      <span className="nx-group-selected-name">
                        {u.displayName.split(' ')[0] || u.username}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Categorized Contact Sections */}
            <div className="nx-group-list-scroll">
              {error && (
                <div
                  role="alert"
                  style={{
                    margin: '10px 16px 0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '9px 12px',
                    borderRadius: 'var(--nx-radius-md)',
                    backgroundColor: 'var(--nx-danger-bg)',
                    color: 'var(--nx-danger)',
                    fontSize: 12.5,
                  }}
                >
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              {searching && totalVisible === 0 ? (
                <div style={{ padding: 36, textAlign: 'center', color: 'var(--nx-text-secondary)', fontSize: 13.5 }}>
                  Searching NEXORA users...
                </div>
              ) : totalVisible === 0 ? (
                <div
                  style={{
                    padding: '44px 20px',
                    textAlign: 'center',
                    color: 'var(--nx-text-secondary)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Users size={28} style={{ color: 'var(--nx-text-muted)' }} />
                  <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)', fontSize: 14.5 }}>
                    No users found
                  </div>
                  <div style={{ fontSize: 13 }}>
                    {searchQuery.trim()
                      ? `No registered users match "${searchQuery.trim()}".`
                      : 'Register another NEXORA user to add group participants.'}
                  </div>
                </div>
              ) : (
                <>
                  {frequentUsers.length > 0 && (
                    <section className="nx-group-section" aria-label="Frequently contacted">
                      <div className="nx-group-section-title">Frequently contacted</div>
                      {frequentUsers.map(renderUserRow)}
                    </section>
                  )}

                  {contactUsers.length > 0 && (
                    <section className="nx-group-section" aria-label="Contacts">
                      <div className="nx-group-section-title">Contacts</div>
                      {contactUsers.map(renderUserRow)}
                    </section>
                  )}

                  {allOtherUsers.length > 0 && (
                    <section className="nx-group-section" aria-label="All users">
                      <div className="nx-group-section-title">All users</div>
                      {allOtherUsers.map(renderUserRow)}
                    </section>
                  )}
                </>
              )}
            </div>

            {/* Bottom Sticky Next Bar */}
            <footer className="nx-group-footer">
              <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)', fontWeight: 600 }}>
                {selectedCount > 0
                  ? `${selectedCount} participant${selectedCount > 1 ? 's' : ''} selected`
                  : 'Select at least 1 participant'}
              </div>
              <Button
                type="button"
                variant="primary"
                disabled={selectedCount === 0}
                onClick={handleGoNext}
              >
                <span>Next</span>
                <ArrowRight size={16} />
              </Button>
            </footer>
          </>
        ) : (
          /* STEP 2: GROUP DETAILS SCREEN */
          <form
            onSubmit={handleCreateGroup}
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
          >
            <header className="nx-group-topbar">
              <button
                type="button"
                className="nx-icon-btn"
                disabled={creating}
                onClick={() => {
                  setError(null);
                  setStep('select');
                }}
                aria-label="Back to participant selection"
              >
                <ArrowLeft size={20} />
              </button>
              <div style={{ minWidth: 0, flex: 1 }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--nx-text-primary)' }}>
                  New Group
                </h2>
                <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                  Add group subject, photo, and description
                </div>
              </div>
            </header>

            <div className="nx-group-details-body">
              {/* Group Profile Image Upload + Name */}
              <div className="nx-group-photo-row">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleSelectImage}
                  style={{ display: 'none' }}
                  aria-label="Upload group profile image"
                />
                <button
                  type="button"
                  className="nx-group-avatar-picker"
                  disabled={creating}
                  onClick={() => fileRef.current?.click()}
                  title="Choose group image"
                  aria-label="Choose group profile image"
                >
                  <Avatar name={name || 'Group'} photoUrl={avatarPreviewUrl} size="xl" />
                  <span className="nx-group-avatar-cam-badge">
                    <Camera size={14} />
                  </span>
                </button>

                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--nx-text-primary)' }}>
                    Group Photo
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                    Optional · JPEG, PNG, or WebP up to 5 MB
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={creating}
                      leftIcon={<Camera size={13} />}
                      onClick={() => fileRef.current?.click()}
                    >
                      {avatarFile ? 'Change Photo' : 'Upload Photo'}
                    </Button>
                    {avatarFile && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={creating}
                        onClick={() => {
                          if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
                          setAvatarFile(null);
                          setAvatarPreviewUrl(null);
                        }}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              <Input
                label="Group Name *"
                placeholder="e.g. NEXORA Core Team"
                value={name}
                maxLength={100}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                helperText={`${name.trim().length}/100 characters · Required`}
                autoFocus
                required
              />

              <Input
                label="Group Description (optional)"
                placeholder="What is this group about?"
                value={description}
                maxLength={500}
                onChange={(e) => setDescription(e.target.value)}
                helperText={`${description.length}/500 characters`}
              />

              {/* Selected Participants Preview + Edit Option */}
              <div className="nx-info-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--nx-text-primary)' }}>
                      Participants: {selectedCount + 1}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                      You (Admin) + {selectedCount} selected participant{selectedCount > 1 ? 's' : ''}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={creating}
                    leftIcon={<Pencil size={13} />}
                    onClick={() => setStep('select')}
                  >
                    Edit participants
                  </Button>
                </div>

                <div className="nx-group-preview-grid">
                  {selectedList.map((u) => (
                    <div key={u.uid} className="nx-group-selected-chip">
                      <div className="nx-group-selected-avatar-wrap">
                        <Avatar
                          name={u.displayName}
                          photoUrl={u.photoUrl}
                          size="md"
                          ringColor="var(--nx-bg-panel)"
                        />
                        {selectedCount > 1 && !creating && (
                          <button
                            type="button"
                            className="nx-group-selected-remove"
                            onClick={() => removeParticipant(u.uid)}
                            aria-label={`Remove ${u.displayName}`}
                          >
                            <X size={11} strokeWidth={2.75} />
                          </button>
                        )}
                      </div>
                      <span className="nx-group-selected-name">
                        {u.displayName.split(' ')[0] || u.username}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {uploadProgress !== null && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--nx-brand)' }}>
                    Uploading group photo... {uploadProgress}%
                  </div>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      backgroundColor: 'var(--nx-bg-elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${uploadProgress}%`,
                        height: '100%',
                        backgroundColor: 'var(--nx-brand)',
                        transition: 'width 120ms ease',
                      }}
                    />
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 'var(--nx-radius-md)',
                    backgroundColor: 'var(--nx-danger-bg)',
                    color: 'var(--nx-danger)',
                    fontSize: 13,
                  }}
                >
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <footer className="nx-group-footer">
              <Button
                type="button"
                variant="secondary"
                disabled={creating}
                onClick={() => setStep('select')}
              >
                Back
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={creating || !name.trim() || selectedCount === 0}
              >
                {creating ? 'Creating Group...' : 'Create Group'}
              </Button>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
};
