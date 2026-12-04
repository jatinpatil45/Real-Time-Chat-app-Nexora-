import { useCallback, useEffect, useState } from 'react';

export type AppSection =
  | 'login'
  | 'register'
  | 'messages'
  | 'contacts'
  | 'profile'
  | 'settings';

export interface AppRoute {
  section: AppSection;
  chatId: string | null;
}

function parseHash(rawHash: string): AppRoute {
  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) {
    return { section: 'messages', chatId: null };
  }
  const [first, second] = cleaned.split('/');
  switch (first) {
    case 'login':
      return { section: 'login', chatId: null };
    case 'register':
      return { section: 'register', chatId: null };
    case 'contacts':
      return { section: 'contacts', chatId: null };
    case 'profile':
      return { section: 'profile', chatId: null };
    case 'settings':
      return { section: 'settings', chatId: null };
    case 'messages':
    default:
      return { section: 'messages', chatId: second || null };
  }
}

function formatHash(route: AppRoute): string {
  if (route.section === 'messages' && route.chatId) {
    return `#/messages/${route.chatId}`;
  }
  return `#/${route.section}`;
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((section: AppSection, chatId: string | null = null) => {
    const next: AppRoute = { section, chatId };
    const hash = formatHash(next);
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    }
    setRoute(next);
  }, []);

  return { route, navigate };
}
