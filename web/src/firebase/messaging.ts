import {
  deleteToken,
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Unsubscribe,
} from 'firebase/messaging';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { app, db } from './config';
import type { UserDeviceToken } from './types';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const WEB_DEVICE_ID_KEY = 'nexora_web_device_id';
const WEB_APP_VERSION = '0.6.0';

export interface RegisteredDeviceItem extends UserDeviceToken {
  deviceId: string;
}

/**
 * Generates or retrieves a stable installation ID for this browser profile so
 * multi-device FCM registration keeps Web browsers and Android devices isolated.
 */
export function getOrCreateWebDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(WEB_DEVICE_ID_KEY);
    if (existing && existing.length >= 8) {
      return existing;
    }
    const randomPart =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 20)
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const nextId = `web_${randomPart}`;
    window.localStorage.setItem(WEB_DEVICE_ID_KEY, nextId);
    return nextId;
  } catch {
    return `web_session_${Date.now().toString(36)}`;
  }
}

export function hasConfiguredVapidKey(): boolean {
  return Boolean(env.VITE_FIREBASE_VAPID_KEY?.trim());
}

/**
 * Requests browser Notification permission, retrieves an FCM Web Push token
 * using the configured VAPID key, and registers it at users/{uid}/devices/{deviceId}.
 */
export async function registerWebPushToken(
  uid: string,
  deviceId: string = getOrCreateWebDeviceId(),
): Promise<{ token: string | null; status: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { token: null, status: 'Browser does not support web notifications.' };
  }

  const supported = await isSupported().catch(() => false);
  if (!supported) {
    return { token: null, status: 'Firebase Cloud Messaging is not supported in this browser.' };
  }

  const vapidKey = env.VITE_FIREBASE_VAPID_KEY?.trim();
  if (!vapidKey) {
    return {
      token: null,
      status:
        'VITE_FIREBASE_VAPID_KEY is not configured. Add your Web Push VAPID key in web/.env.local to register browser push tokens.',
    };
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
  if (permission !== 'granted') {
    return { token: null, status: 'Notification permission was not granted.' };
  }

  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const messaging = getMessaging(app);
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    return { token: null, status: 'Unable to retrieve FCM registration token.' };
  }

  const deviceRef = doc(db, 'users', uid, 'devices', deviceId);
  const existing = await getDoc(deviceRef);
  const now = serverTimestamp();

  await setDoc(
    deviceRef,
    {
      token,
      platform: 'web',
      deviceName: navigator.userAgent.slice(0, 120),
      appVersion: WEB_APP_VERSION,
      notificationsEnabled: true,
      createdAt: existing.exists() ? existing.data().createdAt ?? now : now,
      updatedAt: now,
    },
    { merge: true },
  );

  return { token, status: 'Browser registered for push notifications.' };
}

/**
 * Removes ONLY the current browser's FCM token document on sign-out so other
 * devices belonging to the same account continue receiving notifications.
 */
export async function unregisterCurrentWebDevice(uid: string): Promise<void> {
  const deviceId = getOrCreateWebDeviceId();
  try {
    const supported = await isSupported().catch(() => false);
    if (supported && hasConfiguredVapidKey()) {
      await deleteToken(getMessaging(app)).catch(() => {});
    }
  } catch {
    // Non-fatal in emulator/headless contexts
  }

  try {
    await deleteDoc(doc(db, 'users', uid, 'devices', deviceId));
  } catch {
    // Device may not have been registered
  }
}

export async function removeRegisteredDevice(uid: string, deviceId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'devices', deviceId));
}

export function subscribeUserDevices(
  uid: string,
  callback: (devices: RegisteredDeviceItem[]) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', uid, 'devices'),
    (snap) => {
      const items: RegisteredDeviceItem[] = snap.docs.map((d) => ({
        deviceId: d.id,
        ...(d.data() as UserDeviceToken),
      }));
      callback(items);
    },
    () => callback([]),
  );
}

/**
 * Persists user privacy/notification toggles to Firestore users/{uid}.settings
 * and keeps the current device's notificationsEnabled flag synchronized.
 */
export async function updateUserSettings(
  uid: string,
  nextSettings: {
    readReceipts: boolean;
    lastSeenVisibility: 'everyone' | 'contacts' | 'nobody';
    notificationsEnabled: boolean;
  },
): Promise<void> {
  const now = serverTimestamp();
  await updateDoc(doc(db, 'users', uid), {
    settings: nextSettings,
    updatedAt: now,
  });

  const deviceId = getOrCreateWebDeviceId();
  const deviceRef = doc(db, 'users', uid, 'devices', deviceId);
  const deviceSnap = await getDoc(deviceRef);
  if (deviceSnap.exists()) {
    await updateDoc(deviceRef, {
      notificationsEnabled: nextSettings.notificationsEnabled,
      updatedAt: now,
    });
  }
}

/**
 * Subscribes to foreground FCM messages while the NEXORA web tab is active.
 */
export async function subscribeForegroundMessages(
  handler: (payload: MessagePayload) => void,
): Promise<Unsubscribe | null> {
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  const messaging = getMessaging(app);
  return onMessage(messaging, handler);
}

/**
 * Listens for service worker notification-click deep-link messages to jump straight
 * to the tapped conversation without exposing chatId in the browser URL.
 */
export function subscribeServiceWorkerNavigation(
  onOpenChat: (chatId: string) => void,
): () => void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  const listener = (event: MessageEvent) => {
    const data = event.data as { type?: string; chatId?: string } | null;
    if (data?.type === 'NEXORA_OPEN_CHAT' && typeof data.chatId === 'string' && data.chatId) {
      onOpenChat(data.chatId);
    }
  };

  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}

/**
 * Asks the active service worker for any pending notification chatId from a cold-start
 * notification click so `/messages` opens the target conversation with a clean URL.
 */
export function requestPendingServiceWorkerChat(): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const sendConsume = (worker: ServiceWorker | null | undefined) => {
    try {
      worker?.postMessage({ type: 'NEXORA_CONSUME_PENDING_CHAT' });
    } catch {
      // Ignore transient service worker communication errors
    }
  };

  if (navigator.serviceWorker.controller) {
    sendConsume(navigator.serviceWorker.controller);
    return;
  }

  navigator.serviceWorker.ready
    .then((registration) => sendConsume(registration.active))
    .catch(() => {});
}
