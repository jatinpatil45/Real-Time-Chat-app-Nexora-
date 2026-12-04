import React, { useState } from 'react';
import { AtSign, Mail, MapPin, Phone, ShieldCheck, LogIn } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Input,
  PhaseBanner,
} from '../design-system/components';
import { PREVIEW_CURRENT_USER } from '../data/uiPreviewData';
import type { AppSection } from '../navigation/useAppRoute';

interface ProfileScreenProps {
  onNavigate: (section: AppSection) => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ onNavigate }) => {
  const [displayName, setDisplayName] = useState(PREVIEW_CURRENT_USER.displayName);
  const [bio, setBio] = useState(PREVIEW_CURRENT_USER.bio);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const handleSavePreview = (event: React.FormEvent) => {
    event.preventDefault();
    setSaveNotice(
      'Profile updates will persist to Firestore users/{uid} after Firebase Auth is wired in Phase 2.',
    );
  };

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
              Your unified identity across NEXORA Web and Android.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<LogIn size={15} />}
            onClick={() => onNavigate('login')}
          >
            Preview Login UI
          </Button>
        </div>

        <PhaseBanner message="Showing Phase 1 profile UI preview. Live authenticated profile data loads from Cloud Firestore in Phase 2." />

        {/* Profile Hero Card */}
        <section
          className="nx-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 20,
          }}
        >
          <Avatar name={displayName} size="xl" online ringColor="var(--nx-bg-panel)" />
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700 }}>{displayName}</h2>
              <Badge variant="success">Online Preview</Badge>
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
                <AtSign size={14} /> {PREVIEW_CURRENT_USER.username}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Mail size={14} /> {PREVIEW_CURRENT_USER.email}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MapPin size={14} /> {PREVIEW_CURRENT_USER.location}
              </span>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 13.5, color: 'var(--nx-text-secondary)' }}>
              {bio}
            </p>
          </div>
        </section>

        {/* Editable Form UI */}
        <section className="nx-card">
          <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 700 }}>
            Profile Details (UI Preview)
          </h3>
          <form onSubmit={handleSavePreview} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
              />
              <Input
                label="Username"
                value={PREVIEW_CURRENT_USER.username}
                readOnly
                leadingIcon={<AtSign size={15} />}
                helperText="Unique handle reserved in usernames/{username}"
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 16,
              }}
            >
              <Input
                label="Email"
                value={PREVIEW_CURRENT_USER.email}
                readOnly
                leadingIcon={<Mail size={15} />}
              />
              <Input
                label="Phone"
                value={PREVIEW_CURRENT_USER.phone}
                readOnly
                leadingIcon={<Phone size={15} />}
              />
            </div>

            <Input
              label="Bio"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              helperText="Maximum 250 characters (validated by Firestore security rules)."
            />

            {saveNotice && <PhaseBanner title="Phase 1 Preview" message={saveNotice} />}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button type="submit" variant="primary">
                Save Changes
              </Button>
            </div>
          </form>
        </section>

        {/* Security & Sync Status */}
        <section
          className="nx-card"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 'var(--nx-radius-md)',
                backgroundColor: 'var(--nx-brand-container)',
                color: 'var(--nx-brand)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ShieldCheck size={20} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Firebase Identity Ready</div>
              <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                Connected project: <code>nexora-messaging-app</code> · Security rules verified (10/10)
              </div>
            </div>
          </div>
          <Badge variant="subtle">Spark Free Plan</Badge>
        </section>
      </div>
    </main>
  );
};
