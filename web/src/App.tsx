import React, { useEffect } from 'react';
import { ThemeProvider } from './design-system/ThemeContext';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { NexoraLogo } from './design-system/components';
import { useAppRoute } from './navigation/useAppRoute';
import { AppShell } from './layout/AppShell';
import { LoginScreen } from './screens/LoginScreen';
import { RegisterScreen } from './screens/RegisterScreen';

const NexoraRouter: React.FC = () => {
  const { route, navigate } = useAppRoute();
  const { user, loading } = useAuth();

  const isAuthRoute = route.section === 'login' || route.section === 'register';

  // Enforce protected routes & redirect authenticated users away from auth screens
  useEffect(() => {
    if (loading) return;
    if (!user && !isAuthRoute) {
      navigate('login', null);
    } else if (user && isAuthRoute) {
      navigate('messages', null);
    }
  }, [loading, user, isAuthRoute, navigate]);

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
