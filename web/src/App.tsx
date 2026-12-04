import React from 'react';
import { ThemeProvider } from './design-system/ThemeContext';
import { useAppRoute } from './navigation/useAppRoute';
import { AppShell } from './layout/AppShell';
import { LoginScreen } from './screens/LoginScreen';
import { RegisterScreen } from './screens/RegisterScreen';

const NexoraRouter: React.FC = () => {
  const { route, navigate } = useAppRoute();

  if (route.section === 'login') {
    return <LoginScreen onNavigate={(sec) => navigate(sec, null)} />;
  }

  if (route.section === 'register') {
    return <RegisterScreen onNavigate={(sec) => navigate(sec, null)} />;
  }

  return <AppShell route={route} onNavigate={navigate} />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <NexoraRouter />
    </ThemeProvider>
  );
};

export default App;
