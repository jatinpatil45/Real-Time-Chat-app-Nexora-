import React from 'react';
import {
  MessageSquare,
  Users,
  User,
  Settings,
  Sun,
  Moon,
  LogIn,
} from 'lucide-react';
import { Avatar, Badge, NexoraLogo } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import type { AppSection } from '../navigation/useAppRoute';
import { PREVIEW_CURRENT_USER } from '../data/uiPreviewData';

interface LeftSidebarProps {
  activeSection: AppSection;
  totalUnread: number;
  onNavigate: (section: AppSection) => void;
}

const NAV_ITEMS: Array<{
  id: Extract<AppSection, 'messages' | 'contacts' | 'profile' | 'settings'>;
  label: string;
  Icon: React.FC<{ size?: number }>;
}> = [
  { id: 'messages', label: 'Messages', Icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', Icon: Users },
  { id: 'profile', label: 'Profile', Icon: User },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeSection,
  totalUnread,
  onNavigate,
}) => {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <aside className="nx-sidebar" aria-label="Primary navigation">
      <div>
        <div className="nx-sidebar-brand">
          <div className="nx-sidebar-label">
            <NexoraLogo size={34} showWordmark subtitle="Phase 1 UI" />
          </div>
          <div style={{ display: 'none' }} className="nx-tablet-logo-only">
            <NexoraLogo size={34} showWordmark={false} />
          </div>
        </div>

        <nav className="nx-sidebar-nav">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeSection === id;
            return (
              <button
                key={id}
                type="button"
                className="nx-nav-item"
                data-active={isActive}
                onClick={() => onNavigate(id)}
                title={label}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="nx-nav-item-left">
                  <Icon size={19} />
                  <span className="nx-sidebar-label">{label}</span>
                </span>
                {id === 'messages' && totalUnread > 0 && (
                  <span className="nx-sidebar-label">
                    <Badge variant="brand">{totalUnread}</Badge>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="nx-sidebar-footer">
        <button
          type="button"
          className="nx-nav-item"
          onClick={toggleTheme}
          title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <span className="nx-nav-item-left">
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span className="nx-sidebar-label">
              {resolvedTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </span>
          </span>
        </button>

        <button
          type="button"
          className="nx-nav-item"
          onClick={() => onNavigate('login')}
          title="View Login & Registration UI"
        >
          <span className="nx-nav-item-left">
            <LogIn size={18} />
            <span className="nx-sidebar-label">Auth UI Preview</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('profile')}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '8px',
            marginTop: 4,
            borderRadius: 'var(--nx-radius-md)',
            border: '1px solid var(--nx-border)',
            backgroundColor: 'var(--nx-bg-elevated)',
            textAlign: 'left',
            width: '100%',
          }}
        >
          <Avatar
            name={PREVIEW_CURRENT_USER.displayName}
            size="sm"
            online
            ringColor="var(--nx-bg-elevated)"
          />
          <div className="nx-sidebar-user-meta" style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--nx-text-primary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {PREVIEW_CURRENT_USER.displayName}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--nx-text-secondary)' }}>
              @{PREVIEW_CURRENT_USER.username}
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
};
