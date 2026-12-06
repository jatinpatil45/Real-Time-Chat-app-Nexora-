import React, { useMemo, useState } from 'react';
import { MessageSquarePlus, Plus, Search, Sun, Moon } from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import { formatChatListTime } from '../firebase/formatTime';
import type { ChatDocument, UserProfile } from '../firebase/types';

type FilterTab = 'all' | 'unread';

interface ChatListPanelProps {
  currentUid: string;
  chats: ChatDocument[];
  peersByUid: Record<string, UserProfile>;
  selectedChatId: string | null;
  loading: boolean;
  onSelectChat: (chatId: string) => void;
  onNewChatClick: () => void;
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  currentUid,
  chats,
  peersByUid,
  selectedChatId,
  loading,
  onSelectChat,
  onNewChatClick,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const { resolvedTheme, toggleTheme } = useTheme();

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((chat) => {
      const unread = chat.unreadCounts?.[currentUid] ?? 0;
      if (filter === 'unread' && unread === 0) return false;
      if (!q) return true;

      const peerUid = chat.members.find((m) => m !== currentUid) ?? '';
      const peer = peersByUid[peerUid];
      const title = (chat.name || peer?.displayName || peerUid).toLowerCase();
      const username = (peer?.usernameLower || '').toLowerCase();
      return (
        title.includes(q) ||
        username.includes(q) ||
        (chat.lastMessage || '').toLowerCase().includes(q)
      );
    });
  }, [chats, currentUid, filter, peersByUid, query]);

  return (
    <section className="nx-chatlist-panel" aria-label="Conversations">
      <div
        style={{
          padding: '20px 16px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h1
            style={{
              margin: 0,
              fontFamily: 'var(--nx-font-display)',
              fontSize: 22,
              fontWeight: 700,
              color: 'var(--nx-text-primary)',
            }}
          >
            Messages
          </h1>
          <button
            type="button"
            className="nx-icon-btn"
            onClick={toggleTheme}
            title="Toggle Light / Dark theme"
            aria-label="Toggle Light or Dark theme"
          >
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        <Input
          pill
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversations..."
          aria-label="Search conversations"
          leadingIcon={<Search size={16} />}
        />

        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'unread'] as FilterTab[]).map((tab) => {
            const active = filter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                style={{
                  height: 30,
                  padding: '0 12px',
                  borderRadius: 'var(--nx-radius-pill)',
                  border: `1px solid ${active ? 'transparent' : 'var(--nx-border)'}`,
                  backgroundColor: active ? 'var(--nx-brand)' : 'transparent',
                  color: active ? 'var(--nx-on-brand)' : 'var(--nx-text-secondary)',
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  transition: 'all var(--nx-transition)',
                }}
              >
                {tab}
              </button>
            );
          })}
        </div>
      </div>

      <div className="nx-chatlist-scroll">
        {loading ? (
          <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--nx-text-secondary)' }}>
            Loading conversations...
          </div>
        ) : filteredChats.length === 0 ? (
          <div
            style={{
              padding: '36px 18px',
              textAlign: 'center',
              color: 'var(--nx-text-secondary)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <MessageSquarePlus size={26} style={{ color: 'var(--nx-text-muted)' }} />
            <div style={{ fontWeight: 600, color: 'var(--nx-text-primary)', fontSize: 14 }}>
              {query.trim() ? 'No matching conversations' : 'No conversations yet'}
            </div>
            <div style={{ fontSize: 12.5 }}>
              {query.trim()
                ? `Nothing matched "${query}".`
                : 'Search for a username in Contacts to start a real-time chat.'}
            </div>
          </div>
        ) : (
          filteredChats.map((chat) => {
            const isSelected = chat.chatId === selectedChatId;
            const peerUid = chat.members.find((m) => m !== currentUid) ?? '';
            const peer = peersByUid[peerUid];
            const title = chat.name || peer?.displayName || 'NEXORA User';
            const unread = chat.unreadCounts?.[currentUid] ?? 0;
            const lastText = chat.lastMessage
              ? chat.lastMessageSenderId === currentUid
                ? `You: ${chat.lastMessage}`
                : chat.lastMessage
              : 'No messages yet';
            const timeLabel = formatChatListTime(chat.lastMessageAt ?? chat.updatedAt);

            return (
              <button
                key={chat.chatId}
                type="button"
                className="nx-chat-row"
                data-selected={isSelected}
                onClick={() => onSelectChat(chat.chatId)}
              >
                <Avatar
                  name={title}
                  photoUrl={peer?.photoUrl}
                  size="md"
                  online={Boolean(peer?.isOnline)}
                  ringColor={isSelected ? 'var(--nx-brand-container)' : 'var(--nx-bg-panel)'}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 600,
                        fontSize: 14,
                        color: 'var(--nx-text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {title}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: unread > 0 ? 'var(--nx-brand)' : 'var(--nx-text-muted)',
                        fontWeight: unread > 0 ? 600 : 400,
                        flexShrink: 0,
                      }}
                    >
                      {timeLabel}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginTop: 3,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12.5,
                        color: unread > 0 ? 'var(--nx-text-primary)' : 'var(--nx-text-secondary)',
                        fontWeight: unread > 0 ? 600 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {lastText}
                    </span>
                    {unread > 0 && <Badge variant="brand">{unread}</Badge>}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div
        style={{
          padding: '12px 16px 16px',
          borderTop: '1px solid var(--nx-border)',
          backgroundColor: 'var(--nx-bg-panel)',
        }}
      >
        <Button
          variant="primary"
          fullWidth
          leftIcon={<Plus size={17} />}
          onClick={onNewChatClick}
        >
          New Chat
        </Button>
      </div>
    </section>
  );
};
