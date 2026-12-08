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

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || payload.data?.title || 'NEXORA';
  const body = payload.notification?.body || payload.data?.body || 'You have a new message';
  const chatId = payload.data?.chatId || '';
  const targetUrl = payload.data?.clickAction || (chatId ? `/#/messages/${chatId}` : '/#/messages');

  self.registration.showNotification(title, {
    body,
    tag: chatId || 'nexora-general',
    renotify: true,
    data: {
      url: targetUrl,
      chatId,
      messageId: payload.data?.messageId || '',
    },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const chatId = event.notification.data?.chatId || '';
  const targetUrl =
    event.notification.data?.url || (chatId ? `/#/messages/${chatId}` : '/#/messages');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({
            type: 'NEXORA_OPEN_CHAT',
            chatId,
            url: targetUrl,
          });
          if ('navigate' in client && typeof client.navigate === 'function') {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
