import React from 'react';
import { MessageSquare, Settings, User, Users } from 'lucide-react';
import { LeftSidebar } from '../components/LeftSidebar';
import { ChatListPanel } from '../components/ChatListPanel';
import { ConversationPanel } from '../components/ConversationPanel';
import { ContactsScreen } from '../screens/ContactsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { PREVIEW_CHATS } from '../data/uiPreviewData';
import type { AppRoute, AppSection } from '../navigation/useAppRoute';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (section: AppSection, chatId?: string | null) => void;
}

const MOBILE_TABS: Array<{
  id: Extract<AppSection, 'messages' | 'contacts' | 'profile' | 'settings'>;
  label: string;
  Icon: React.FC<{ size?: number }>;
}> = [
  { id: 'messages', label: 'Messages', Icon: MessageSquare },
  { id: 'contacts', label: 'Contacts', Icon: Users },
  { id: 'profile', label: 'Profile', Icon: User },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ route, onNavigate }) => {
  const totalUnread = PREVIEW_CHATS.reduce((sum, c) => sum + c.unread, 0);
  const activeChat =
    PREVIEW_CHATS.find((c) => c.id === route.chatId) ?? PREVIEW_CHATS[0];

  const isMobileThreadOpen = route.section === 'messages' && Boolean(route.chatId);

  return (
    <div className="nx-shell">
      <LeftSidebar
        activeSection={route.section}
        totalUnread={totalUnread}
        onNavigate={(section) => onNavigate(section, null)}
      />

      <div
        className="nx-workspace"
        data-mobile-thread-open={isMobileThreadOpen ? 'true' : 'false'}
      >
        {route.section === 'messages' && (
          <>
            <ChatListPanel
              chats={PREVIEW_CHATS}
              selectedChatId={activeChat.id}
              onSelectChat={(chatId) => onNavigate('messages', chatId)}
              onNewChatClick={() => onNavigate('contacts', null)}
            />
            <ConversationPanel
              chat={activeChat}
              onBackMobile={() => onNavigate('messages', null)}
            />
          </>
        )}

        {route.section === 'contacts' && (
          <ContactsScreen onOpenChat={(chatId) => onNavigate('messages', chatId)} />
        )}

        {route.section === 'profile' && (
          <ProfileScreen onNavigate={(section) => onNavigate(section, null)} />
        )}

        {route.section === 'settings' && (
          <SettingsScreen onNavigate={(section) => onNavigate(section, null)} />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="nx-mobile-bottom-nav"
        data-hidden={isMobileThreadOpen ? 'true' : 'false'}
        aria-label="Mobile navigation"
      >
        {MOBILE_TABS.map(({ id, label, Icon }) => {
          const active = route.section === id;
          return (
            <button
              key={id}
              type="button"
              className="nx-mobile-tab"
              data-active={active}
              onClick={() => onNavigate(id, null)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
