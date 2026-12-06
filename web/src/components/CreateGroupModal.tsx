import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, Check, Search, Users, X } from 'lucide-react';
import { Avatar, Button, Input } from '../design-system/components';
import { createGroupChat, searchUsersByUsername } from '../firebase/chatService';
import type { UserProfile } from '../firebase/types';

interface CreateGroupModalProps {
  currentUid: string;
  onClose: () => void;
  onCreated: (chatId: string) => void;
}

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({
  currentUid,
  onClose,
  onCreated,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const list = await searchUsersByUsername(query, currentUid);
        if (!cancelled) setUsers(list);
      } catch {
        // Ignore transient search error
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, currentUid]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  const toggleMember = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleSelectImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const chatId = await createGroupChat({
        creatorUid: currentUid,
        name,
        description,
        memberUids: selectedUids,
        avatarFile,
        onProgress: (pct) => setUploadProgress(pct),
      });
      onCreated(chatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create group.');
      setUploadProgress(null);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Group"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        backgroundColor: 'rgba(11, 17, 32, 0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        className="nx-card"
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: '90vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          padding: 24,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Users size={20} style={{ color: 'var(--nx-brand)' }} />
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Create Group</h2>
          </div>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Avatar name={name || 'Group'} photoUrl={avatarPreviewUrl} size="lg" />
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleSelectImage}
              style={{ display: 'none' }}
              aria-label="Choose group image"
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Camera size={14} />}
                onClick={() => fileRef.current?.click()}
              >
                {avatarFile ? 'Change Group Image' : 'Set Group Image'}
              </Button>
              <span style={{ fontSize: 11.5, color: 'var(--nx-text-secondary)' }}>
                Optional · JPEG/PNG/WebP up to 5 MB
              </span>
            </div>
          </div>

          <Input
            label="Group Name"
            placeholder="NEXORA Launch Team"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <Input
            label="Description (optional)"
            placeholder="What is this group about?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Add Members ({selectedUids.length} selected)
            </label>
            <Input
              pill
              placeholder="Search users by @username..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leadingIcon={<Search size={15} />}
            />

            <div
              style={{
                maxHeight: 190,
                overflowY: 'auto',
                border: '1px solid var(--nx-border)',
                borderRadius: 'var(--nx-radius-md)',
                padding: 6,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {users.length === 0 ? (
                <div style={{ padding: 14, textAlign: 'center', fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                  No matching users found.
                </div>
              ) : (
                users.map((u) => {
                  const picked = selectedUids.includes(u.uid);
                  return (
                    <button
                      key={u.uid}
                      type="button"
                      onClick={() => toggleMember(u.uid)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 'var(--nx-radius-sm)',
                        border: 'none',
                        backgroundColor: picked ? 'var(--nx-brand-container)' : 'transparent',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                        <Avatar name={u.displayName} photoUrl={u.photoUrl} size="sm" />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.displayName}</div>
                          <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                            @{u.username}
                          </div>
                        </div>
                      </div>
                      {picked && <Check size={16} style={{ color: 'var(--nx-brand)', flexShrink: 0 }} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {uploadProgress !== null && (
            <div style={{ fontSize: 12.5, color: 'var(--nx-brand)', fontWeight: 600 }}>
              Uploading group image... {uploadProgress}%
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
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
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
            <Button type="button" variant="secondary" onClick={onClose} disabled={creating}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={creating || selectedUids.length === 0}>
              {creating ? 'Creating...' : 'Create Group'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
