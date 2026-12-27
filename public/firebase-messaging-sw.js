/* MastiBase Web Push Service Worker (FCM HTTP v1 compatible)
 * Handles background push notifications (with PNG/JPG banner images) and notification click navigation.
 * Contains zero hardcoded credentials or mock tokens.
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { notification: { title: 'MastiBase', body: event.data ? event.data.text() : '' } };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'MastiBase Notification';
  const body = notif.body || data.body || '';
  const image = notif.image || data.imageUrl || undefined;
  const icon = notif.icon || data.iconUrl || '/notification-icon.png';
  const actionUrl = data.actionUrl || (payload.fcmOptions && payload.fcmOptions.link) || '/';

  const options = {
    body,
    icon,
    badge: '/notification-icon.png',
    image,
    tag: data.campaignId || data.notificationId || `mb_${Date.now()}`,
    renotify: true,
    data: {
      ...data,
      actionUrl,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const rawTarget = typeof data.actionUrl === 'string' && data.actionUrl.trim() ? data.actionUrl.trim() : '/';
  const safeTarget =
    rawTarget.startsWith('/') && !rawTarget.startsWith('//')
      ? rawTarget
      : /^https?:\/\//i.test(rawTarget)
      ? rawTarget
      : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          try {
            client.postMessage({ type: 'MASTIBASE_NOTIFICATION_CLICK', data });
          } catch {}
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(safeTarget);
      }
      return undefined;
    })
  );
});
