import { useCallback, useEffect, useRef, useState } from 'react';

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

export interface NavigateOptions {
  replace?: boolean;
}

interface NexoraHistoryState {
  __nexoraRoute: true;
  section: AppSection;
  chatId: string | null;
}

interface ResolvedRoute {
  route: AppRoute;
  needsUrlCleanup: boolean;
  fromLegacyDeepLink: boolean;
}

const ACTIVE_CHAT_STORAGE_KEY = 'nexora_active_chat_id';
const SAFE_CHAT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const VALID_SECTIONS = new Set<AppSection>([
  'login',
  'register',
  'messages',
  'contacts',
  'profile',
  'settings',
]);

function sanitizeChatId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const trimmed = decoded.trim();
  return SAFE_CHAT_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function readStoredChatId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sanitizeChatId(window.sessionStorage.getItem(ACTIVE_CHAT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredChatId(chatId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (chatId) {
      window.sessionStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, chatId);
    } else {
      window.sessionStorage.removeItem(ACTIVE_CHAT_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions (e.g. private browsing)
  }
}

export function clearStoredChatId(): void {
  writeStoredChatId(null);
}

function formatCleanPath(section: AppSection): string {
  return `/${section}`;
}

function isNexoraHistoryState(value: unknown): value is NexoraHistoryState {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    record.__nexoraRoute === true &&
    typeof record.section === 'string' &&
    VALID_SECTIONS.has(record.section as AppSection) &&
    (record.chatId === null || typeof record.chatId === 'string')
  );
}

function buildHistoryState(route: AppRoute): NexoraHistoryState {
  return {
    __nexoraRoute: true,
    section: route.section,
    chatId: route.section === 'messages' ? sanitizeChatId(route.chatId) : null,
  };
}

/**
 * Parses both clean paths (`/messages`, `/contacts`) and legacy links
 * (`/#/messages/dm_...`, `/messages/dm_...`, `/chat/dm_...`, `/#/login`).
 */
function parseSegments(raw: string): { route: AppRoute; hadLegacyFormat: boolean } {
  const cleaned = raw.replace(/^[#/]+/, '').replace(/\/+$/, '').trim();
  if (!cleaned) {
    return { route: { section: 'messages', chatId: null }, hadLegacyFormat: false };
  }

  const parts = cleaned.split('/').filter(Boolean);
  const first = (parts[0] ?? '').toLowerCase();
  const second = sanitizeChatId(parts[1]);

  switch (first) {
    case 'login':
      return { route: { section: 'login', chatId: null }, hadLegacyFormat: parts.length > 1 };
    case 'register':
      return { route: { section: 'register', chatId: null }, hadLegacyFormat: parts.length > 1 };
    case 'contacts':
      return { route: { section: 'contacts', chatId: null }, hadLegacyFormat: parts.length > 1 };
    case 'profile':
      return { route: { section: 'profile', chatId: null }, hadLegacyFormat: parts.length > 1 };
    case 'settings':
      return { route: { section: 'settings', chatId: null }, hadLegacyFormat: parts.length > 1 };
    case 'chat':
    case 'messages':
      return {
        route: { section: 'messages', chatId: second },
        hadLegacyFormat: Boolean(second) || first === 'chat' || parts.length > 1,
      };
    default:
      return { route: { section: 'messages', chatId: null }, hadLegacyFormat: true };
  }
}

function resolveCurrentRoute(options?: {
  fromPopState?: boolean;
  popState?: unknown;
}): ResolvedRoute {
  const rawHash = window.location.hash;
  const rawPathname = window.location.pathname;
  const historyState = options?.fromPopState ? options.popState : window.history.state;

  // 1. Legacy hash links (e.g. /#/messages/dm_..., /#/contacts, /#/login)
  if (rawHash && rawHash !== '#') {
    const { route } = parseSegments(rawHash);
    return {
      route,
      needsUrlCleanup: true,
      fromLegacyDeepLink: route.section === 'messages' && Boolean(route.chatId),
    };
  }

  // 2. Pathname parsing (also catches legacy/direct deep links like /messages/dm_... or /chat/dm_...)
  const { route: pathRoute, hadLegacyFormat } = parseSegments(rawPathname);
  if (hadLegacyFormat) {
    return {
      route: pathRoute,
      needsUrlCleanup: true,
      fromLegacyDeepLink: pathRoute.section === 'messages' && Boolean(pathRoute.chatId),
    };
  }

  const canonicalPath = formatCleanPath(pathRoute.section);
  const needsPathNormalize = rawPathname !== canonicalPath || Boolean(rawHash);

  // 3. Browser history state (preserves selected chatId across Back/Forward and page reload)
  if (isNexoraHistoryState(historyState) && historyState.section === pathRoute.section) {
    return {
      route: {
        section: historyState.section,
        chatId: historyState.section === 'messages' ? sanitizeChatId(historyState.chatId) : null,
      },
      needsUrlCleanup: needsPathNormalize,
      fromLegacyDeepLink: false,
    };
  }

  // 4. Refresh fallback for /messages when history.state was not populated
  if (pathRoute.section === 'messages' && !options?.fromPopState) {
    const storedChatId = readStoredChatId();
    return {
      route: { section: 'messages', chatId: storedChatId },
      needsUrlCleanup: true,
      fromLegacyDeepLink: false,
    };
  }

  return {
    route: pathRoute,
    needsUrlCleanup: needsPathNormalize || !isNexoraHistoryState(historyState),
    fromLegacyDeepLink: false,
  };
}

function syncSessionStorageForRoute(route: AppRoute): void {
  if (route.section === 'messages') {
    writeStoredChatId(route.chatId);
  } else if (route.section === 'login' || route.section === 'register') {
    clearStoredChatId();
  }
}

export function useAppRoute() {
  const initialRef = useRef<ResolvedRoute | null>(null);
  if (initialRef.current === null) {
    initialRef.current = resolveCurrentRoute();
  }

  const [route, setRoute] = useState<AppRoute>(() => initialRef.current!.route);
  const routeRef = useRef<AppRoute>(route);
  routeRef.current = route;

  const initialDeepLinkChatIdRef = useRef<string | null>(
    initialRef.current.fromLegacyDeepLink ? initialRef.current.route.chatId : null,
  );

  // Scrub legacy hashes/IDs from the address bar immediately on load and seed history.state
  useEffect(() => {
    const initial = initialRef.current;
    if (!initial) return;
    syncSessionStorageForRoute(initial.route);
    if (initial.needsUrlCleanup) {
      window.history.replaceState(
        buildHistoryState(initial.route),
        '',
        formatCleanPath(initial.route.section),
      );
    }
  }, []);

  // Support browser Back/Forward navigation and any external legacy hash navigation
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const resolved = resolveCurrentRoute({ fromPopState: true, popState: event.state });
      routeRef.current = resolved.route;
      syncSessionStorageForRoute(resolved.route);
      if (resolved.needsUrlCleanup) {
        window.history.replaceState(
          buildHistoryState(resolved.route),
          '',
          formatCleanPath(resolved.route.section),
        );
      }
      setRoute(resolved.route);
    };

    const onHashChange = () => {
      if (!window.location.hash || window.location.hash === '#') return;
      const resolved = resolveCurrentRoute();
      routeRef.current = resolved.route;
      syncSessionStorageForRoute(resolved.route);
      window.history.replaceState(
        buildHistoryState(resolved.route),
        '',
        formatCleanPath(resolved.route.section),
      );
      setRoute(resolved.route);
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const navigate = useCallback(
    (section: AppSection, chatId: string | null = null, options?: NavigateOptions) => {
      const normalizedChatId = section === 'messages' ? sanitizeChatId(chatId) : null;
      const next: AppRoute = { section, chatId: normalizedChatId };
      const targetPath = formatCleanPath(section);
      const historyState = buildHistoryState(next);
      const replace = Boolean(options?.replace);

      const current = routeRef.current;
      const isSameRoute =
        current.section === next.section &&
        current.chatId === next.chatId &&
        window.location.pathname === targetPath &&
        !window.location.hash;

      if (isSameRoute && !replace) {
        return;
      }

      if (replace) {
        window.history.replaceState(historyState, '', targetPath);
      } else {
        window.history.pushState(historyState, '', targetPath);
      }

      routeRef.current = next;
      syncSessionStorageForRoute(next);
      setRoute(next);
    },
    [],
  );

  const consumeInitialDeepLinkChatId = useCallback((): string | null => {
    const value = initialDeepLinkChatIdRef.current;
    initialDeepLinkChatIdRef.current = null;
    return value;
  }, []);

  return { route, navigate, consumeInitialDeepLinkChatId };
}
