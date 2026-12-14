import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  MailWarning,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  Moon,
  RefreshCw,
  Send,
  Settings,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { Button, NexoraLogo } from '../design-system/components';
import { useTheme } from '../design-system/ThemeContext';
import { LeftSidebar } from '../components/LeftSidebar';
import { ChatListPanel } from '../components/ChatListPanel';
import { ConversationPanel } from '../components/ConversationPanel';
import { CreateGroupModal } from '../components/CreateGroupModal';
import { ContactsScreen } from '../screens/ContactsScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { useAuth } from '../auth/AuthContext';
import { mapFirebaseError, resendEmailVerification } from '../firebase/authService';
import { hasChatActivity } from '../firebase/chatService';
import type { ChatDocument, UserProfile } from '../firebase/types';
import {
  requestPendingServiceWorkerChat,
  subscribeForegroundMessages,
  subscribeServiceWorkerNavigation,
} from '../firebase/messaging';
import { useUserChats } from '../hooks/useUserChats';
import type { AppRoute, AppSection, NavigateOptions } from '../navigation/useAppRoute';

interface AppShellProps {
  route: AppRoute;
  onNavigate: (section: AppSection, chatId?: string | null, options?: NavigateOptions) => void;
}

interface IncomingToast {
  title: string;
  body: string;
  chatId: string;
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
  const { user, profile, emailVerified, refreshVerificationStatus } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();
  const currentUid = user?.uid ?? '';
  const currentUserName = profile?.displayName || user?.displayName || 'You';
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [draftPrivateChat, setDraftPrivateChat] = useState<{
    chatId: string;
    peer: UserProfile;
  } | null>(null);
  const [incomingToast, setIncomingToast] = useState<IncomingToast | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('nexora_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);

  const handleToggleHamburger = useCallback(() => {
    const isDesktop =
      typeof window !== 'undefined' && window.matchMedia('(min-width: 1100px)').matches;
    if (isDesktop) {
      setSidebarCollapsed((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem('nexora_sidebar_collapsed', String(next));
        } catch {
          // ignore storage restrictions
        }
        return next;
      });
    } else {
      setDrawerOpen((prev) => !prev);
    }
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  // Close drawer on Escape key or when resizing up to desktop breakpoint
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    const media = window.matchMedia('(min-width: 1100px)');
    const onMediaChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    media.addEventListener('change', onMediaChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      media.removeEventListener('change', onMediaChange);
    };
  }, [drawerOpen]);

  const handleBannerResend = async () => {
    setVerifyBusy(true);
    setVerifyFeedback(null);
    try {
      await resendEmailVerification();
      setVerifyFeedback(`Verification mail sent to ${user?.email ?? 'your email'}.`);
    } catch (err) {
      setVerifyFeedback(mapFirebaseError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleBannerRefresh = async () => {
    setVerifyBusy(true);
    setVerifyFeedback(null);
    try {
      const ok = await refreshVerificationStatus();
      if (!ok) {
        setVerifyFeedback('Not verified yet—open the link in your inbox first.');
      }
    } catch (err) {
      setVerifyFeedback(mapFirebaseError(err));
    } finally {
      setVerifyBusy(false);
    }
  };

  const {
    chats,
    peersByUid,
    presenceByUid,
    chatPrefsById,
    blockedUids,
    totalUnread,
    loading,
  } = useUserChats(user?.uid);

  const activeChats = chats.filter((c) => hasChatActivity(c));

  const effectivePeersByUid = draftPrivateChat
    ? { ...peersByUid, [draftPrivateChat.peer.uid]: peersByUid[draftPrivateChat.peer.uid] ?? draftPrivateChat.peer }
    : peersByUid;

  const selectedChat: ChatDocument | null = (() => {
    if (route.chatId) {
      const existing = chats.find((c) => c.chatId === route.chatId);
      if (existing) return existing;
      if (draftPrivateChat && draftPrivateChat.chatId === route.chatId && currentUid) {
        const members = [currentUid, draftPrivateChat.peer.uid].sort();
        const nowPlaceholder = { seconds: Math.floor(Date.now() / 1000), nanoseconds: 0 };
        return {
          chatId: draftPrivateChat.chatId,
          type: 'private',
          members,
          lastMessage: '',
          lastMessageType: null,
          lastMessageSenderId: null,
          lastMessageAt: null,
          unreadCounts: { [members[0]]: 0, [members[1]]: 0 },
          deliveredCursors: {},
          readCursors: {},
          createdBy: currentUid,
          createdAt: nowPlaceholder,
          updatedAt: nowPlaceholder,
        };
      }
      return null;
    }
    return (
      activeChats.find((c) => !chatPrefsById[c.chatId]?.archived) ??
      activeChats[0] ??
      null
    );
  })();

  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = route.section === 'messages' ? selectedChat?.chatId ?? null : null;
  const chatPrefsRef = useRef(chatPrefsById);
  chatPrefsRef.current = chatPrefsById;

  // Guard against stale, deleted, or unauthorized chatIds after refresh or legacy link load
  useEffect(() => {
    if (loading || route.section !== 'messages' || !route.chatId) return undefined;
    const existsInAuthorizedChats = chats.some((c) => c.chatId === route.chatId);
    const matchesDraft = Boolean(draftPrivateChat && draftPrivateChat.chatId === route.chatId);
    if (existsInAuthorizedChats || matchesDraft) return undefined;

    const timer = window.setTimeout(() => {
      onNavigate('messages', null, { replace: true });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [loading, route.section, route.chatId, chats, draftPrivateChat, onNavigate]);

  // Select a conversation cleanly while preserving deterministic Browser Back/Forward history
  const handleSelectChat = useCallback(
    (nextChatId: string) => {
      if (route.section === 'messages' && route.chatId === nextChatId) {
        return;
      }
      const isDesktop =
        typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
      if (isDesktop && route.section === 'messages' && !route.chatId && selectedChat) {
        if (selectedChat.chatId === nextChatId) {
          onNavigate('messages', nextChatId, { replace: true });
          return;
        }
        onNavigate('messages', selectedChat.chatId, { replace: true });
      }
      onNavigate('messages', nextChatId);
    },
    [route.section, route.chatId, selectedChat, onNavigate],
  );

  // Handle Service Worker notification click deep-linking (opens the exact conversation)
  useEffect(() => {
    const unsub = subscribeServiceWorkerNavigation((chatId) => {
      onNavigate('messages', chatId);
    });
    requestPendingServiceWorkerChat();
    return unsub;
  }, [onNavigate]);

  // Handle foreground FCM notifications (respects muted conversations & currently active chat)
  useEffect(() => {
    if (!user) return undefined;
    let active = true;
    let unsub: (() => void) | null = null;

    void subscribeForegroundMessages((payload) => {
      if (!active) return;
      const chatId = payload.data?.chatId ?? '';
      if (!chatId) return;
      if (chatPrefsRef.current[chatId]?.muted) return;
      if (activeChatIdRef.current === chatId) return;

      const title = payload.notification?.title || payload.data?.title || 'New message';
      const body = payload.notification?.body || payload.data?.body || 'Tap to view conversation';

      setIncomingToast({ title, body, chatId });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setIncomingToast(null), 6000);
    }).then((fn) => {
      if (active) unsub = fn;
      else fn?.();
    });

    return () => {
      active = false;
      unsub?.();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [user]);

  const isMobileThreadOpen = route.section === 'messages' && Boolean(route.chatId);

  return (
    <div className="nx-shell">
      <div
        className="nx-drawer-backdrop"
        data-open={drawerOpen ? 'true' : 'false'}
        onClick={handleCloseDrawer}
        aria-hidden="true"
      />

      <div
        className="nx-sidebar-rail-spacer"
        data-active={drawerOpen ? 'true' : 'false'}
        aria-hidden="true"
      />

      <LeftSidebar
        activeSection={route.section}
        totalUnread={totalUnread}
        collapsed={sidebarCollapsed}
        drawerOpen={drawerOpen}
        onToggleHamburger={handleToggleHamburger}
        onCloseDrawer={handleCloseDrawer}
        onNavigate={(section) => onNavigate(section, null)}
      />

      <div className="nx-main-column">
        <header
          className="nx-mobile-topbar"
          data-hidden={isMobileThreadOpen ? 'true' : 'false'}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="nx-icon-btn nx-hamburger-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="nx-primary-sidebar"
            >
              <Menu size={21} />
            </button>
            <NexoraLogo size={28} showWordmark />
          </div>

          <button
            type="button"
            className="nx-icon-btn"
            onClick={toggleTheme}
            title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
            aria-label="Toggle Light or Dark theme"
          >
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </header>

        {user && !emailVerified && (
          <div className="nx-verify-banner" role="status">
            <div className="nx-verify-banner-text">
              <MailWarning size={16} style={{ flexShrink: 0 }} />
              <span>
                {verifyFeedback ?? (
                  <>
                    Verify your email (<strong>{user.email}</strong>) to secure your account.
                  </>
                )}
              </span>
            </div>
            <div className="nx-verify-banner-actions">
              <button
                type="button"
                className="nx-verify-banner-btn"
                disabled={verifyBusy}
                onClick={handleBannerResend}
              >
                <Send size={13} />
                <span>Resend mail</span>
              </button>
              <button
                type="button"
                className="nx-verify-banner-btn nx-verify-banner-btn-primary"
                disabled={verifyBusy}
                onClick={handleBannerRefresh}
              >
                <RefreshCw size={13} />
                <span>I&apos;ve verified</span>
              </button>
            </div>
          </div>
        )}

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
              presenceByUid={presenceByUid}
              chatPrefsById={chatPrefsById}
              selectedChatId={selectedChat?.chatId ?? null}
              loading={loading}
              onSelectChat={handleSelectChat}
              onNewChatClick={() => onNavigate('contacts', null)}
              onNewGroupClick={() => setShowCreateGroup(true)}
            />

            {selectedChat ? (
              <ConversationPanel
                currentUid={currentUid}
                currentUserName={currentUserName}
                chat={selectedChat}
                isPersistedChat={chats.some((c) => c.chatId === selectedChat.chatId)}
                peersByUid={effectivePeersByUid}
                presenceByUid={presenceByUid}
                chatPrefs={chatPrefsById[selectedChat.chatId]}
                blockedUids={blockedUids}
                onBackMobile={() => onNavigate('messages', null)}
                onLeftGroup={() => onNavigate('messages', null)}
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
                    maxWidth: 380,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <MessageSquarePlus size={36} style={{ color: 'var(--nx-brand)' }} />
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>
                    Start a private chat or group
                  </h2>
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--nx-text-secondary)' }}>
                    Search users by username in Contacts or create a group conversation.
                  </p>
                  <div style={{ display: 'flex', gap: 10 }}>
                    <Button variant="primary" onClick={() => onNavigate('contacts', null)}>
                      Search Users
                    </Button>
                    <Button variant="secondary" onClick={() => setShowCreateGroup(true)}>
                      Create Group
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {route.section === 'contacts' && (
          <ContactsScreen
            onOpenChat={(chatId, peer) => {
              if (peer) {
                setDraftPrivateChat({ chatId, peer });
              }
              onNavigate('messages', chatId);
            }}
          />
        )}

        {route.section === 'profile' && (
          <ProfileScreen onNavigate={(section) => onNavigate(section, null)} />
        )}

        {route.section === 'settings' && (
          <SettingsScreen
            blockedUids={blockedUids}
            peersByUid={peersByUid}
            onNavigate={(section) => onNavigate(section, null)}
          />
        )}
        </div>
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

      {/* Foreground FCM Notification Toast (tap opens the exact conversation) */}
      {incomingToast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 18,
            right: 18,
            zIndex: 80,
            maxWidth: 360,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '12px 14px',
            borderRadius: 'var(--nx-radius-md)',
            backgroundColor: 'var(--nx-bg-panel)',
            border: '1px solid var(--nx-brand)',
            boxShadow: 'var(--nx-shadow-md)',
          }}
        >
          <Bell size={18} style={{ color: 'var(--nx-brand)', flexShrink: 0 }} />
          <button
            type="button"
            onClick={() => {
              const target = incomingToast.chatId;
              setIncomingToast(null);
              onNavigate('messages', target);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              border: 'none',
              background: 'transparent',
              textAlign: 'left',
              padding: 0,
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--nx-text-primary)' }}>
              {incomingToast.title}
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--nx-text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {incomingToast.body}
            </div>
          </button>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setIncomingToast(null)}
            className="nx-icon-btn"
            style={{ width: 28, height: 28 }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {showCreateGroup && currentUid && (
        <CreateGroupModal
          currentUid={currentUid}
          chats={chats}
          peersByUid={peersByUid}
          presenceByUid={presenceByUid}
          onClose={() => setShowCreateGroup(false)}
          onCreated={(chatId) => {
            setShowCreateGroup(false);
            onNavigate('messages', chatId);
          }}
        />
      )}
    </div>
  );
};
