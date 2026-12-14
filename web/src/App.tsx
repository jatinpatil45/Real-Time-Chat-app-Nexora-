import React, { useEffect, useRef, useState } from 'react';
import { ThemeProvider } from './design-system/ThemeContext';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { NexoraLogo } from './design-system/components';
import { clearStoredChatId, useAppRoute } from './navigation/useAppRoute';
import { AppShell } from './layout/AppShell';
import { LoginScreen } from './screens/LoginScreen';
import { RegisterScreen } from './screens/RegisterScreen';
import { VerifyEmailScreen } from './screens/VerifyEmailScreen';

const NexoraRouter: React.FC = () => {
  const { route, navigate, consumeInitialDeepLinkChatId } = useAppRoute();
  const { user, loading, emailVerified } = useAuth();
  const [verifyDismissedForUid, setVerifyDismissedForUid] = useState<string | null>(null);
  const pendingDeepLinkChatIdRef = useRef<string | null>(null);
  const prevUidRef = useRef<string | null>(null);

  const isAuthRoute = route.section === 'login' || route.section === 'register';

  // Enforce protected routes & redirect authenticated users away from auth screens
  useEffect(() => {
    if (loading) return;

    if (!user) {
      // Clear any leftover conversation ID if a previously signed-in user just logged out
      if (prevUidRef.current !== null) {
        pendingDeepLinkChatIdRef.current = null;
        prevUidRef.current = null;
      } else {
        const deepLinkChatId = consumeInitialDeepLinkChatId();
        if (deepLinkChatId) {
          pendingDeepLinkChatIdRef.current = deepLinkChatId;
        }
      }

      clearStoredChatId();
      if (!isAuthRoute) {
        navigate('login', null, { replace: true });
      }
      return;
    }

    prevUidRef.current = user.uid;

    if (isAuthRoute) {
      const targetChatId =
        pendingDeepLinkChatIdRef.current ?? consumeInitialDeepLinkChatId();
      pendingDeepLinkChatIdRef.current = null;
      navigate('messages', targetChatId, { replace: true });
    } else {
      // Already on an authenticated route (e.g. legacy link while logged in)
      consumeInitialDeepLinkChatId();
    }
  }, [loading, user, isAuthRoute, navigate, consumeInitialDeepLinkChatId]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          backgroundColor: 'var(--nx-bg-canvas)',
        }}
      >
        <NexoraLogo size={44} showWordmark />
        <span style={{ fontSize: 13.5, color: 'var(--nx-text-secondary)' }}>
          Restoring your NEXORA session...
        </span>
      </div>
    );
  }

  if (!user) {
    if (route.section === 'register') {
      return <RegisterScreen onNavigate={(sec) => navigate(sec, null)} />;
    }
    return <LoginScreen onNavigate={(sec) => navigate(sec, null)} />;
  }

  if (isAuthRoute) {
    return null;
  }

  if (!emailVerified && verifyDismissedForUid !== user.uid) {
    return (
      <VerifyEmailScreen
        onContinueUnverified={() => setVerifyDismissedForUid(user.uid)}
      />
    );
  }

  return <AppShell route={route} onNavigate={navigate} />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NexoraRouter />
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
