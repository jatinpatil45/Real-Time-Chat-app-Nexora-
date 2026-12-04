import React, { useMemo, useState } from 'react';
import { Plus, Search, Sun, Moon } from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import type { PreviewChat } from '../data/uiPreviewData';

type FilterTab = 'all' | 'unread' | 'groups';

interface ChatListPanelProps {
  chats: PreviewChat[];
  selectedChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onNewChatClick: () => void;
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  chats,
  selectedChatId,
  onSelectChat,
  onNewChatClick,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const { resolvedTheme, toggleTheme } = useTheme();

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return chats.filter((chat) => {
      if (filter === 'unread' && chat.unread === 0) return false;
      if (filter === 'groups' && chat.type !== 'group') return false;
      if (!q) return true;
      return (
        chat.name.toLowerCase().includes(q) ||
        chat.lastMessage.toLowerCase().includes(q) ||
        chat.handle.toLowerCase().includes(q)
      );
    });
  }, [chats, filter, query]);

  return (
    <section className="nx-chatlist-panel" aria-label="Conversations">
      {/* Header */}
      <div
        style={{
          padding: '20px 16px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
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
            <Badge variant="subtle">Preview</Badge>
          </div>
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

        {/* Filter Chips */}
        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'unread', 'groups'] as FilterTab[]).map((tab) => {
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

      {/* Scrollable Chat List */}
      <div className="nx-chatlist-scroll">
        {filteredChats.length === 0 ? (
          <div
            style={{
              padding: '40px 16px',
              textAlign: 'center',
              color: 'var(--nx-text-secondary)',
              fontSize: 13,
            }}
          >
            No conversations match &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filteredChats.map((chat) => {
            const isSelected = chat.id === selectedChatId;
            return (
              <button
                key={chat.id}
                type="button"
                className="nx-chat-row"
                data-selected={isSelected}
                onClick={() => onSelectChat(chat.id)}
              >
                <Avatar
                  name={chat.name}
                  size="md"
                  online={chat.online}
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
                      {chat.name}
                    </span>
                    <span
                      style={{
                        fontSize: 11.5,
                        color: chat.unread > 0 ? 'var(--nx-brand)' : 'var(--nx-text-muted)',
                        fontWeight: chat.unread > 0 ? 600 : 400,
                        flexShrink: 0,
                      }}
                    >
                      {chat.time}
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
                        color: chat.typing ? 'var(--nx-online)' : 'var(--nx-text-secondary)',
                        fontWeight: chat.typing ? 500 : 400,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {chat.typing ? 'Typing...' : chat.lastMessage}
                    </span>
                    {chat.unread > 0 && <Badge variant="brand">{chat.unread}</Badge>}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Bottom New Chat CTA (matching light reference layout) */}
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
