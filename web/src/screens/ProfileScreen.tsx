import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AtSign,
  Camera,
  CheckCircle2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import { useAuth } from '../auth/AuthContext';
import {
  mapFirebaseError,
  resendEmailVerification,
  updateUserProfile,
  uploadProfilePhoto,
  validateBio,
  validateDisplayName,
  validateUsername,
} from '../firebase/authService';
import type { AppSection } from '../navigation/useAppRoute';

interface ProfileScreenProps {
  onNavigate: (section: AppSection) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ onNavigate }) => {
  const { user, profile, emailVerified, refreshVerificationStatus, logout } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayName, setDisplayName] = useState(
    profile?.displayName ?? user?.displayName ?? '',
  );
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');

  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Sync live Firestore profile updates (including edits made on Android!)
  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setBio(profile.bio ?? '');
  }, [profile?.displayName, profile?.username, profile?.bio]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const validationError =
      validateDisplayName(displayName) ||
      validateUsername(username) ||
      validateBio(bio);
    if (validationError) {
      setFeedback({ kind: 'error', text: validationError });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await updateUserProfile({
        uid: user.uid,
        displayName,
        bio,
        username,
        currentUsernameLower: profile?.usernameLower,
      });
      setFeedback({
        kind: 'success',
        text: 'Profile saved to Cloud Firestore and synced across devices.',
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setSaving(false);
    }
  };

  const handlePhotoSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user) return;

    setUploadingPhoto(true);
    setUploadPercent(0);
    setFeedback(null);
    try {
      await uploadProfilePhoto(user.uid, file, (pct) => setUploadPercent(pct));
      setFeedback({
        kind: 'success',
        text: 'Profile photo uploaded to Firebase Storage and saved to your profile.',
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setUploadingPhoto(false);
      setUploadPercent(null);
    }
  };

  const handleResendVerification = async () => {
    setVerificationBusy(true);
    setFeedback(null);
    try {
      await resendEmailVerification();
      setFeedback({
        kind: 'success',
        text: 'Verification email sent. Check your inbox (or Firebase Emulator logs locally).',
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerificationBusy(true);
    setFeedback(null);
    try {
      const verified = await refreshVerificationStatus();
      setFeedback({
        kind: verified ? 'success' : 'error',
        text: verified
          ? 'Your email address is verified.'
          : 'Email is not verified yet. Open the verification link and try refreshing again.',
      });
    } catch (err) {
      setFeedback({ kind: 'error', text: mapFirebaseError(err) });
    } finally {
      setVerificationBusy(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    onNavigate('login');
  };

  const effectiveName = profile?.displayName || user?.displayName || 'NEXORA User';
  const effectiveHandle = profile?.username ? `@${profile.username}` : 'No username';
  const effectiveEmail = profile?.email || user?.email || '';
  const effectivePhoto = profile?.photoUrl ?? user?.photoURL ?? null;

  return (
    <main className="nx-page-panel" aria-label="Profile">
      <div className="nx-page-inner">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--nx-font-display)',
                fontSize: 26,
                fontWeight: 700,
              }}
            >
              Profile
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
              Manage your live NEXORA identity synced across Web and Android.
            </p>
          </div>
          <Button
            variant="danger"
            size="sm"
            leftIcon={<LogOut size={15} />}
            onClick={handleSignOut}
          >
            Sign Out
          </Button>
        </div>

        {/* Email Verification Status Banner */}
        {!emailVerified ? (
          <section
            className="nx-card"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              backgroundColor: 'var(--nx-warning-bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ShieldAlert size={20} style={{ color: 'var(--nx-warning)', flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Verify your email address</div>
                <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                  We sent a verification link to <strong>{effectiveEmail}</strong>.
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button
                variant="secondary"
                size="sm"
                disabled={verificationBusy}
                onClick={handleResendVerification}
              >
                Resend Email
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={verificationBusy}
                leftIcon={<RefreshCw size={14} />}
                onClick={handleRefreshVerification}
              >
                Refresh Status
              </Button>
            </div>
          </section>
        ) : (
          <section
            className="nx-card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '14px 18px',
            }}
          >
            <ShieldCheck size={19} style={{ color: 'var(--nx-online)', flexShrink: 0 }} />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>
              Email verified ({effectiveEmail})
            </span>
          </section>
        )}

        {/* Profile Hero & Firebase Storage Avatar Upload */}
        <section
          className="nx-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 20,
          }}
        >
          <div style={{ position: 'relative' }}>
            <Avatar
              name={effectiveName}
              photoUrl={effectivePhoto}
              size="xl"
              online
              ringColor="var(--nx-bg-panel)"
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhotoSelected}
              style={{ display: 'none' }}
              aria-label="Upload profile photo"
            />
          </div>

          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{effectiveName}</h2>
              <Badge variant={emailVerified ? 'success' : 'warning'}>
                {emailVerified ? 'Verified' : 'Unverified'}
              </Badge>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 16,
                marginTop: 8,
                fontSize: 13,
                color: 'var(--nx-text-secondary)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <AtSign size={14} /> {effectiveHandle.replace(/^@/, '')}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mail size={14} /> {effectiveEmail}
              </span>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 13.5, color: 'var(--nx-text-secondary)' }}>
              {profile?.bio || 'Add a short bio so contacts know who you are.'}
            </p>
          </div>

          <Button
            variant="secondary"
            size="sm"
            disabled={uploadingPhoto}
            leftIcon={<Camera size={15} />}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploadingPhoto
              ? `Uploading${uploadPercent !== null ? ` (${uploadPercent}%)` : '...'}`
              : 'Upload Photo'}
          </Button>
        </section>

        {/* Editable Profile Details */}
        <section className="nx-card">
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700 }}>Edit Profile</h3>
          <form
            onSubmit={handleSaveProfile}
            style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 16,
              }}
            >
              <Input
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
              />
              <Input
                label="Unique Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                leadingIcon={<AtSign size={15} />}
                helperText={`Normalized key: ${username.trim().toLowerCase() || '—'}`}
              />
            </div>

            <Input
              label="Email"
              value={effectiveEmail}
              readOnly
              leadingIcon={<Mail size={15} />}
              helperText={`Firebase UID: ${user?.uid ?? ''}`}
            />

            <Input
              label="Bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell people a bit about yourself..."
              helperText={`${bio.length}/250 characters`}
            />

            {feedback && (
              <div
                role={feedback.kind === 'error' ? 'alert' : 'status'}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 'var(--nx-radius-md)',
                  backgroundColor:
                    feedback.kind === 'error'
                      ? 'var(--nx-danger-bg)'
                      : 'rgba(22, 196, 127, 0.14)',
                  color: feedback.kind === 'error' ? 'var(--nx-danger)' : 'var(--nx-online)',
                  fontSize: 13,
                }}
              >
                {feedback.kind === 'error' ? (
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                ) : (
                  <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                )}
                <span>{feedback.text}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
};
