import React, { useState } from 'react';
import { Bell, Database, Eye, LogOut, Monitor, Moon, Shield, Sun, UserCheck } from 'lucide-react';
import { Badge, Button, Switch } from '../design-system/components';
import { useTheme, type ThemePreference } from '../design-system/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import { unblockUser } from '../firebase/chatService';
import type { UserProfile } from '../firebase/types';
import type { AppSection } from '../navigation/useAppRoute';

interface SettingsScreenProps {
  blockedUids?: Set<string>;
  peersByUid?: Record<string, UserProfile>;
  onNavigate: (section: AppSection) => void;
}

const THEME_OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  desc: string;
  Icon: React.FC<{ size?: number }>;
}> = [
  { id: 'light', label: 'Light', desc: 'Crisp porcelain surfaces', Icon: Sun },
  { id: 'dark', label: 'Dark', desc: 'Midnight obsidian palette', Icon: Moon },
  { id: 'system', label: 'System', desc: 'Follow OS preference', Icon: Monitor },
];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  blockedUids = new Set(),
  peersByUid = {},
  onNavigate,
}) => {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const { user, profile, emailVerified, isEmulatorMode, logout } = useAuth();
  const [readReceipts, setReadReceipts] = useState(true);
  const [pushPreview, setPushPreview] = useState(true);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);

  const handleSignOut = async () => {
    await logout();
    onNavigate('login');
  };

  return (
    <main className="nx-page-panel" aria-label="Settings">
      <div className="nx-page-inner">
        <div>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--nx-font-display)',
              fontSize: 26,
              fontWeight: 700,
            }}
          >
            Settings
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
            Customize appearance, privacy preferences, and manage your session.
          </p>
        </div>

        {/* Appearance / Light & Dark Theme Selector */}
        <section className="nx-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Appearance</h2>
              <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--nx-text-secondary)' }}>
                Active theme: <strong style={{ textTransform: 'capitalize' }}>{resolvedTheme}</strong>
              </p>
            </div>
            <Badge variant="subtle">Live</Badge>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 12,
            }}
          >
            {THEME_OPTIONS.map(({ id, label, desc, Icon }) => {
              const active = preference === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreference(id)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: 16,
                    borderRadius: 'var(--nx-radius-md)',
                    border: `2px solid ${active ? 'var(--nx-brand)' : 'var(--nx-border)'}`,
                    backgroundColor: active ? 'var(--nx-brand-container)' : 'var(--nx-bg-elevated)',
                    textAlign: 'left',
                    transition: 'all var(--nx-transition)',
                  }}
                >
                  <span style={{ color: active ? 'var(--nx-brand)' : 'var(--nx-text-primary)' }}>
                    <Icon size={20} />
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--nx-text-primary)' }}>
                      {label}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)', marginTop: 2 }}>
                      {desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Privacy & Notifications */}
        <section className="nx-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Privacy & Notifications</h2>

          {[
            {
              Icon: Eye,
              title: 'Read Receipts',
              desc: 'Show blue double-check marks when messages are read.',
              checked: readReceipts,
              onChange: setReadReceipts,
            },
            {
              Icon: Shield,
              title: 'Online Presence',
              desc: 'Share live availability via Realtime Database onDisconnect().',
              checked: showOnlineStatus,
              onChange: setShowOnlineStatus,
            },
            {
              Icon: Bell,
              title: 'Push Notifications (FCM)',
              desc: 'Deliver background alerts to registered Web & Android devices.',
              checked: pushPreview,
              onChange: setPushPreview,
            },
          ].map(({ Icon, title, desc, checked, onChange }) => (
            <div
              key={title}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                paddingTop: 12,
                borderTop: '1px solid var(--nx-border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 'var(--nx-radius-sm)',
                    backgroundColor: 'var(--nx-bg-elevated)',
                    color: 'var(--nx-brand)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Icon size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>{desc}</div>
                </div>
              </div>
              <Switch checked={checked} onChange={onChange} ariaLabel={title} />
            </div>
          ))}
        </section>

        {/* Blocked Users Management (Phase 4) */}
        <section className="nx-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Blocked Users</h2>
            <Badge variant="subtle">{blockedUids.size}</Badge>
          </div>
          {blockedUids.size === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
              You haven&apos;t blocked any users.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {Array.from(blockedUids).map((blockedId) => {
                const blockedPeer = peersByUid[blockedId];
                return (
                  <div
                    key={blockedId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 'var(--nx-radius-md)',
                      backgroundColor: 'var(--nx-bg-elevated)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                        {blockedPeer?.displayName || blockedId}
                      </div>
                      {blockedPeer?.username && (
                        <div style={{ fontSize: 12, color: 'var(--nx-text-secondary)' }}>
                          @{blockedPeer.username}
                        </div>
                      )}
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<UserCheck size={14} />}
                      onClick={() => user && void unblockUser(user.uid, blockedId)}
                    >
                      Unblock
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Authenticated Session & Backend Info */}
        <section
          className="nx-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Database size={18} style={{ color: 'var(--nx-brand)', flexShrink: 0 }} />
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)', lineHeight: 1.55 }}>
              <div style={{ fontWeight: 700, color: 'var(--nx-text-primary)' }}>
                Signed in as {profile?.displayName || user?.email} (@{profile?.username || '—'})
              </div>
              <div>
                Backend: <strong>{isEmulatorMode ? 'Local Emulator Suite' : 'Firebase Cloud'}</strong>{' '}
                · Project: <code>nexora-messaging-app</code> · Email:{' '}
                <strong>{emailVerified ? 'Verified' : 'Unverified'}</strong>
              </div>
            </div>
          </div>
          <Button
            variant="danger"
            size="sm"
            leftIcon={<LogOut size={15} />}
            onClick={handleSignOut}
          >
            Sign Out
          </Button>
        </section>
      </div>
    </main>
  );
};
