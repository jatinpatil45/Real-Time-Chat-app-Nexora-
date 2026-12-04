import React, { useState } from 'react';
import { Bell, Database, Eye, LogIn, Monitor, Moon, Shield, Sun, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  PhaseBanner,
  Switch,
} from '../design-system/components';
import { useTheme, type ThemePreference } from '../design-system/ThemeContext';
import type { AppSection } from '../navigation/useAppRoute';

interface SettingsScreenProps {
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

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onNavigate }) => {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const [readReceipts, setReadReceipts] = useState(true);
  const [pushPreview, setPushPreview] = useState(true);
  const [showOnlineStatus, setShowOnlineStatus] = useState(true);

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
            Customize appearance, privacy controls, and inspect backend readiness.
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

        {/* Privacy & Notifications Controls (UI State) */}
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

        {/* Firebase Backend Status */}
        <section className="nx-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Database size={18} style={{ color: 'var(--nx-brand)' }} />
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Firebase Backend Status</h2>
          </div>
          <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)', lineHeight: 1.6 }}>
            Project ID: <code>nexora-messaging-app</code> · Firestore: <code>asia-south1</code> ·
            Realtime Database: <code>asia-southeast1</code> · Plan: <strong>Spark (Free)</strong>
          </div>
          <PhaseBanner message="Preference toggles update local UI state in Phase 1 and will sync to Firestore users/{uid}.settings in Phase 2." />
        </section>

        {/* Quick Links to Auth UI Screens */}
        <section
          className="nx-card"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Authentication Screens (Phase 1 UI)</div>
            <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
              Inspect the Login and Registration screen foundations anytime.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<LogIn size={15} />}
              onClick={() => onNavigate('login')}
            >
              Login Screen
            </Button>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<UserPlus size={15} />}
              onClick={() => onNavigate('register')}
            >
              Register Screen
            </Button>
          </div>
        </section>
      </div>
    </main>
  );
};
