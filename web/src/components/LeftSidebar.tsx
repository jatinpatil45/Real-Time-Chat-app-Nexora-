import React from 'react';
import {
  MessageSquare,
  Users,
  User,
  Settings,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { Avatar, Badge, NexoraLogo } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import { useAuth } from '../auth/AuthContext';
import type { AppSection } from '../navigation/useAppRoute';

interface LeftSidebarProps {
  activeSection: AppSection;
  totalUnread: number;
  collapsed: boolean;
  drawerOpen: boolean;
  onToggleHamburger: () => void;
  onCloseDrawer: () => void;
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
  collapsed,
  drawerOpen,
  onToggleHamburger,
  onCloseDrawer,
  onNavigate,
}) => {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { user, profile, logout } = useAuth();

  const displayName = profile?.displayName || user?.displayName || 'NEXORA User';
  const handle = profile?.username ? `@${profile.username}` : user?.email || '';
  const photoUrl = profile?.photoUrl ?? user?.photoURL ?? null;

  const handleNavClick = (section: AppSection) => {
    onNavigate(section);
    onCloseDrawer();
  };

  const handleSignOut = async () => {
    onCloseDrawer();
    await logout();
    onNavigate('login');
  };

  return (
    <aside
      id="nx-primary-sidebar"
      className="nx-sidebar"
      data-collapsed={collapsed ? 'true' : 'false'}
      data-drawer-open={drawerOpen ? 'true' : 'false'}
      aria-label="Primary navigation"
    >
      <div className="nx-sidebar-top">
        <div className="nx-sidebar-brand">
          <NexoraLogo size={34} showWordmark wordmarkClassName="nx-sidebar-label" />

          {drawerOpen ? (
            <button
              type="button"
              className="nx-icon-btn nx-hamburger-btn"
              onClick={onCloseDrawer}
              title="Close menu"
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </button>
          ) : (
            <button
              type="button"
              className="nx-icon-btn nx-hamburger-btn"
              onClick={onToggleHamburger}
              title={collapsed ? 'Expand sidebar' : 'Toggle menu'}
              aria-label={collapsed ? 'Expand navigation menu' : 'Collapse navigation menu'}
              aria-expanded={!collapsed}
              aria-controls="nx-primary-sidebar"
            >
              <Menu size={20} />
            </button>
          )}
        </div>

        <nav className="nx-sidebar-nav">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const isActive = activeSection === id;
            const showUnread = id === 'messages' && totalUnread > 0;
            return (
              <button
                key={id}
                type="button"
                className="nx-nav-item"
                data-active={isActive}
                onClick={() => handleNavClick(id)}
                title={label}
                aria-current={isActive ? 'page' : undefined}
              >
                <span className="nx-nav-item-left">
                  <span className="nx-nav-icon-wrap">
                    <Icon size={19} />
                    {showUnread && <span className="nx-nav-unread-dot" aria-hidden="true" />}
                  </span>
                  <span className="nx-sidebar-label">{label}</span>
                </span>
                {showUnread && (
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
          onClick={handleSignOut}
          title="Sign out"
        >
          <span className="nx-nav-item-left">
            <LogOut size={18} />
            <span className="nx-sidebar-label">Sign Out</span>
          </span>
        </button>

        <button
          type="button"
          className="nx-sidebar-profile-btn"
          onClick={() => handleNavClick('profile')}
          title={displayName}
        >
          <Avatar
            name={displayName}
            photoUrl={photoUrl}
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
              {displayName}
            </div>
            <div
              style={{
                fontSize: 11.5,
                color: 'var(--nx-text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {handle}
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
};
