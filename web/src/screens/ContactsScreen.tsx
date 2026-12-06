import React, { useEffect, useState } from 'react';
import { AlertCircle, MessageSquare, Search, Users } from 'lucide-react';
import { Avatar, Badge, Button, Input } from '../design-system/components';
import { useAuth } from '../auth/AuthContext';
import { getOrCreatePrivateChat, searchUsersByUsername } from '../firebase/chatService';
import type { UserProfile } from '../firebase/types';

interface ContactsScreenProps {
  onOpenChat: (chatId: string) => void;
}

export const ContactsScreen: React.FC<ContactsScreenProps> = ({ onOpenChat }) => {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserProfile[]>([]);
  const [searching, setSearching] = useState(true);
  const [openingUid, setOpeningUid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    setSearching(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const found = await searchUsersByUsername(query, user.uid);
        if (!cancelled) {
          setResults(found);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to search users.');
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, user]);

  const handleStartPrivateChat = async (target: UserProfile) => {
    if (!user) return;
    setOpeningUid(target.uid);
    setError(null);
    try {
      const chatId = await getOrCreatePrivateChat(user.uid, target.uid);
      onOpenChat(chatId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open private chat.');
    } finally {
      setOpeningUid(null);
    }
  };

  return (
    <main className="nx-page-panel" aria-label="Contacts">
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
            Contacts
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--nx-text-secondary)', fontSize: 14 }}>
            Search registered NEXORA users by username and start a private 1:1 conversation.
          </p>
        </div>

        <Input
          pill
          placeholder="Search users by @username (e.g. alex.mercer)..."
          aria-label="Search users by username"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leadingIcon={<Search size={16} />}
        />

        {error && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 'var(--nx-radius-md)',
              backgroundColor: 'var(--nx-danger-bg)',
              color: 'var(--nx-danger)',
              fontSize: 13,
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {searching ? (
          <div className="nx-card" style={{ textAlign: 'center', color: 'var(--nx-text-secondary)' }}>
            Searching NEXORA directory...
          </div>
        ) : results.length === 0 ? (
          <div
            className="nx-card"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              padding: '40px 24px',
              textAlign: 'center',
            }}
          >
            <Users size={28} style={{ color: 'var(--nx-text-muted)' }} />
            <div style={{ fontWeight: 700, fontSize: 15 }}>No matching users found</div>
            <div style={{ fontSize: 13, color: 'var(--nx-text-secondary)' }}>
              {query.trim()
                ? `No registered account starts with "@${query.trim().replace(/^@/, '')}".`
                : 'Register a second NEXORA account to start messaging in real time.'}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: 14,
            }}
          >
            {results.map((contact) => (
              <div
                key={contact.uid}
                className="nx-card"
                style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar
                    name={contact.displayName}
                    photoUrl={contact.photoUrl}
                    size="md"
                    online={Boolean(contact.isOnline)}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 15,
                        color: 'var(--nx-text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {contact.displayName}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--nx-text-secondary)' }}>
                      @{contact.username}
                    </div>
                  </div>
                  <Badge variant={contact.isOnline ? 'success' : 'subtle'}>
                    {contact.isOnline ? 'Online' : 'User'}
                  </Badge>
                </div>

                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--nx-text-secondary)',
                    lineHeight: 1.45,
                    minHeight: 20,
                  }}
                >
                  {contact.bio || 'NEXORA user'}
                </div>

                <div style={{ marginTop: 'auto', paddingTop: 4 }}>
                  <Button
                    variant="primary"
                    size="sm"
                    fullWidth
                    disabled={openingUid === contact.uid}
                    leftIcon={<MessageSquare size={15} />}
                    onClick={() => handleStartPrivateChat(contact)}
                  >
                    {openingUid === contact.uid ? 'Opening...' : 'Message'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
};
