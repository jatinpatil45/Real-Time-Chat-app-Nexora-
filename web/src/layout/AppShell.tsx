import React from 'react';
import { MessageSquare, MessageSquarePlus, Settings, User, Users } from 'lucide-react';
import { Button } from '../design-system/components';
import { LeftSidebar } from '../components/LeftSidebar';
import { ChatListPanel } from '../components/ChatListPanel';
import { ConversationPanel } from '../components/ConversationPanel';
import { ContactsScreen } from '../screens/ContactsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { useAuth } from '../auth/AuthContext';
import { useUserChats } from '../hooks/useUserChats';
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
  const { user, profile } = useAuth();
  const currentUid = user?.uid ?? '';
  const currentUserName = profile?.displayName || user?.displayName || 'You';
  const { chats, peersByUid, totalUnread, loading } = useUserChats(user?.uid);

  const selectedChat = route.chatId
    ? chats.find((c) => c.chatId === route.chatId) ?? null
    : chats[0] ?? null;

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
              currentUid={currentUid}
              chats={chats}
              peersByUid={peersByUid}
              selectedChatId={selectedChat?.chatId ?? null}
              loading={loading}
              onSelectChat={(chatId) => onNavigate('messages', chatId)}
              onNewChatClick={() => onNavigate('contacts', null)}
            />

            {selectedChat ? (
              <ConversationPanel
                currentUid={currentUid}
                currentUserName={currentUserName}
                chat={selectedChat}
                peer={
                  peersByUid[selectedChat.members.find((m) => m !== currentUid) ?? ''] ?? null
                }
                onBackMobile={() => onNavigate('messages', null)}
              />
            ) : (
              <div
                className="nx-conversation-wrap"
                style={{
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 32,
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    maxWidth: 360,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <MessageSquarePlus size={36} style={{ color: 'var(--nx-brand)' }} />
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                    Start a private conversation
                  </h2>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--nx-text-secondary)' }}>
                    Search users by username in Contacts to open a real-time 1:1 chat.
                  </p>
                  <Button variant="primary" onClick={() => onNavigate('contacts', null)}>
                    Search Users
                  </Button>
                </div>
              </div>
            )}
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
