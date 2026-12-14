/* eslint-disable no-undef */
/**
 * NEXORA Web Push Service Worker (Firebase Cloud Messaging)
 * Served from the web app root as /firebase-messaging-sw.js
 *
 * Uses the public NEXORA Firebase Web App client config from:
 *   firebase apps:sdkconfig WEB 1:922224501052:web:bd1a7e18a5871199b3fe39
 * (Firebase Web client config is public by design; never place server secrets here.)
 */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyBJV1lAfmjr98-qTQu27CNeawg-E2z_kDw',
  authDomain: 'nexora-messaging-app.firebaseapp.com',
  databaseURL: 'https://nexora-messaging-app-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'nexora-messaging-app',
  storageBucket: 'nexora-messaging-app.firebasestorage.app',
  messagingSenderId: '922224501052',
  appId: '1:922224501052:web:bd1a7e18a5871199b3fe39',
});

const messaging = firebase.messaging();

// Holds a tapped notification's chatId briefly across cold-start openWindow('/messages')
// so the address bar stays cleanly at /messages without exposing chatId.
let pendingNotificationChat = null;

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || payload.data?.title || 'NEXORA';
  const body = payload.notification?.body || payload.data?.body || 'You have a new message';
  const chatId = payload.data?.chatId || '';

  self.registration.showNotification(title, {
    body,
    tag: chatId || 'nexora-general',
    renotify: true,
    data: {
      url: '/messages',
      chatId,
      messageId: payload.data?.messageId || '',
    },
  });
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'NEXORA_CONSUME_PENDING_CHAT') return;
  if (!pendingNotificationChat) return;

  const isFresh = Date.now() - pendingNotificationChat.at < 30000;
  const chatId = isFresh ? pendingNotificationChat.chatId : '';
  pendingNotificationChat = null;

  if (chatId && event.source && typeof event.source.postMessage === 'function') {
    event.source.postMessage({
      type: 'NEXORA_OPEN_CHAT',
      chatId,
      url: '/messages',
    });
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const chatId = event.notification.data?.chatId || '';
  const cleanUrl = '/messages';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          if (chatId) {
            client.postMessage({
              type: 'NEXORA_OPEN_CHAT',
              chatId,
              url: cleanUrl,
            });
          }
          return client.focus();
        }
      }

      if (chatId) {
        pendingNotificationChat = { chatId, at: Date.now() };
      }
      if (clients.openWindow) {
        return clients.openWindow(cleanUrl);
      }
      return undefined;
    }),
  );
});
