import {
  getMessaging,
  getToken,
  isSupported,
  onMessage,
  type MessagePayload,
  type Unsubscribe,
} from 'firebase/messaging';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { app, db } from './config';

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

/**
 * Requests browser Notification permission, retrieves an FCM registration token
 * using the Web Push VAPID key from Firebase Console, and stores it under
 * users/{uid}/devices/{deviceId} in Cloud Firestore.
 */
export async function registerWebPushToken(
  uid: string,
  deviceId: string,
): Promise<string | null> {
  if (!(await isSupported())) {
    return null;
  }

  const vapidKey = env.VITE_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    throw new Error(
      'VITE_FIREBASE_VAPID_KEY is not set. Generate a Web Push certificate in Firebase Console -> Project Settings -> Cloud Messaging.',
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return null;
  }

  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const messaging = getMessaging(app);
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    return null;
  }

  await setDoc(
    doc(db, 'users', uid, 'devices', deviceId),
    {
      token,
      platform: 'web',
      deviceName: navigator.userAgent.slice(0, 120),
      notificationsEnabled: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return token;
}

/**
 * Subscribes to foreground FCM messages while the NEXORA web tab is active.
 */
export async function subscribeForegroundMessages(
  handler: (payload: MessagePayload) => void,
): Promise<Unsubscribe | null> {
  if (!(await isSupported())) {
    return null;
  }
  const messaging = getMessaging(app);
  return onMessage(messaging, handler);
}
