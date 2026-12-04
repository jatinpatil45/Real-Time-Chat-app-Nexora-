import React, { useMemo, useState } from 'react';
import { MessageSquare, Search, UserPlus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Input,
  PhaseBanner,
} from '../design-system/components';
import { PREVIEW_CHATS } from '../data/uiPreviewData';

interface ContactsScreenProps {
  onOpenChat: (chatId: string) => void;
}

export const ContactsScreen: React.FC<ContactsScreenProps> = ({ onOpenChat }) => {
  const [query, setQuery] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const contacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PREVIEW_CHATS.filter((c) => c.type === 'direct').filter((contact) => {
      if (onlineOnly && !contact.online) return false;
      if (!q) return true;
      return (
        contact.name.toLowerCase().includes(q) ||
        contact.handle.toLowerCase().includes(q) ||
        contact.role.toLowerCase().includes(q)
      );
    });
  }, [onlineOnly, query]);

  return (
    <main className="nx-page-panel" aria-label="Contacts">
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
              Contacts
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
              Discover people by @username and manage your NEXORA directory.
            </p>
          </div>
          <Button
            variant="primary"
            leftIcon={<UserPlus size={16} />}
            onClick={() =>
              setNotice(
                'Searching live users via Firestore usernames/{handle} will be connected in Phase 2.',
              )
            }
          >
            Add Contact
          </Button>
        </div>

        <PhaseBanner message="Displaying Phase 1 UI preview contacts. Live user lookup connects to Cloud Firestore in Phase 2." />
        {notice && <PhaseBanner title="Coming in Phase 2" message={notice} />}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <Input
              pill
              placeholder="Search contacts by name, handle, or role..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              leadingIcon={<Search size={16} />}
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              variant={!onlineOnly ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setOnlineOnly(false)}
            >
              All ({PREVIEW_CHATS.filter((c) => c.type === 'direct').length})
            </Button>
            <Button
              variant={onlineOnly ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setOnlineOnly(true)}
            >
              Online Only
            </Button>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 14,
          }}
        >
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="nx-card"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar name={contact.name} size="md" online={contact.online} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--nx-text-primary)' }}>
                    {contact.name}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                    {contact.handle}
                  </div>
                </div>
                <Badge variant={contact.online ? 'success' : 'subtle'}>
                  {contact.online ? 'Online' : 'Away'}
                </Badge>
              </div>

              <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)', lineHeight: 1.45 }}>
                <strong style={{ color: 'var(--nx-text-primary)' }}>{contact.role}</strong> —{' '}
                {contact.bio}
              </div>

              <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                <Button
                  variant="secondary"
                  size="sm"
                  fullWidth
                  leftIcon={<MessageSquare size={15} />}
                  onClick={() => onOpenChat(contact.id)}
                >
                  Open Conversation UI
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
};
