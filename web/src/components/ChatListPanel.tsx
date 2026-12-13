import React, { useMemo, useState } from 'react';
import {
  BellOff,
  MessageSquarePlus,
  Moon,
  Pin,
  Plus,
  Search,
  Sun,
  Users,
} from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import { formatChatListTime } from '../firebase/formatTime';
import { hasChatActivity } from '../firebase/chatService';
import type {
  ChatDocument,
  ComputedPresence,
  UserChatPrefs,
  UserProfile,
} from '../firebase/types';

type FilterTab = 'all' | 'unread' | 'groups' | 'archived';

interface ChatListPanelProps {
  currentUid: string;
  chats: ChatDocument[];
  peersByUid: Record<string, UserProfile>;
  presenceByUid: Record<string, ComputedPresence>;
  chatPrefsById: Record<string, UserChatPrefs>;
  selectedChatId: string | null;
  loading: boolean;
  onSelectChat: (chatId: string) => void;
  onNewChatClick: () => void;
  onNewGroupClick: () => void;
}

export const ChatListPanel: React.FC<ChatListPanelProps> = ({
  currentUid,
  chats,
  peersByUid,
  presenceByUid,
  chatPrefsById,
  selectedChatId,
  loading,
  onSelectChat,
  onNewChatClick,
  onNewGroupClick,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const { resolvedTheme, toggleTheme } = useTheme();

  const activeChats = useMemo(
    () => chats.filter((c) => hasChatActivity(c)),
    [chats],
  );

  const archivedCount = useMemo(
    () => activeChats.filter((c) => Boolean(chatPrefsById[c.chatId]?.archived)).length,
    [activeChats, chatPrefsById],
  );

  const filteredChats = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeChats.filter((chat) => {
      const prefs = chatPrefsById[chat.chatId];
      const isArchived = Boolean(prefs?.archived);
      const unread = chat.unreadCounts?.[currentUid] ?? 0;

      if (filter === 'archived') {
        if (!isArchived) return false;
      } else {
        if (isArchived) return false;
        if (filter === 'unread' && unread === 0) return false;
        if (filter === 'groups' && chat.type !== 'group') return false;
      }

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
  }, [activeChats, chatPrefsById, currentUid, filter, peersByUid, query]);

  return (
    <section className="nx-chatlist-panel" aria-label="Conversations">
      <div
        style={{
          padding: '20px 16px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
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
            className="nx-icon-btn nx-hide-mobile"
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

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['all', 'unread', 'groups', 'archived'] as FilterTab[]).map((tab) => {
            const active = filter === tab;
            const label =
              tab === 'archived' && archivedCount > 0 ? `Archived (${archivedCount})` : tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                style={{
                  height: 30,
                  padding: '0 11px',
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
                {label}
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
              {filter === 'archived'
                ? 'No archived chats'
                : filter === 'groups'
                  ? 'No groups yet'
                  : 'No conversations yet'}
            </div>
            <div style={{ fontSize: 12.5 }}>
              {filter === 'groups'
                ? 'Create a group to chat with multiple members.'
                : 'Search users by username in Contacts or create a new group.'}
            </div>
          </div>
        ) : (
          filteredChats.map((chat) => {
            const isSelected = chat.chatId === selectedChatId;
            const isGroup = chat.type === 'group';
            const peerUid = chat.members.find((m) => m !== currentUid) ?? '';
            const peer = peersByUid[peerUid];
            const prefs = chatPrefsById[chat.chatId];
            const title = isGroup
              ? chat.name || 'Group Chat'
              : peer?.displayName || 'NEXORA User';
            const avatarUrl = isGroup ? chat.photoUrl : peer?.photoUrl;
            const isOnline = !isGroup && Boolean(presenceByUid[peerUid]?.isOnline);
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
                  photoUrl={avatarUrl}
                  size="md"
                  online={isOnline}
                  ringColor={isSelected ? 'var(--nx-brand-container)' : 'var(--nx-bg-panel)'}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontWeight: 600,
                        fontSize: 14,
                        color: 'var(--nx-text-primary)',
                        minWidth: 0,
                        overflow: 'hidden',
                      }}
                    >
                      {isGroup && (
                        <Users size={13} style={{ color: 'var(--nx-brand)', flexShrink: 0 }} />
                      )}
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {title}
                      </span>
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: 11.5,
                        color: unread > 0 && !prefs?.muted ? 'var(--nx-brand)' : 'var(--nx-text-muted)',
                        fontWeight: unread > 0 ? 600 : 400,
                        flexShrink: 0,
                      }}
                    >
                      {prefs?.pinned && <Pin size={11} style={{ color: 'var(--nx-brand)' }} />}
                      {prefs?.muted && <BellOff size={11} style={{ color: 'var(--nx-text-muted)' }} />}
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
                    {unread > 0 && (
                      <Badge variant={prefs?.muted ? 'subtle' : 'brand'}>{unread}</Badge>
                    )}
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
          display: 'flex',
          gap: 8,
        }}
      >
        <Button
          variant="primary"
          leftIcon={<Plus size={16} />}
          onClick={onNewChatClick}
          style={{ flex: 1 }}
        >
          New Chat
        </Button>
        <Button
          variant="secondary"
          leftIcon={<Users size={15} />}
          onClick={onNewGroupClick}
          style={{ flex: 1 }}
        >
          New Group
        </Button>
      </div>
    </section>
  );
};
