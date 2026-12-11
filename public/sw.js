/* eslint-env serviceworker */
const STATIC_CACHE_NAME = 'our-universe-static-v3';
const recentNotificationClicks = new Map();

const SAFE_STATIC_PREFIXES = [
  '/_expo/static/',
  '/icons/',
  '/images/',
  '/audio/',
  '/models/',
];

const SAFE_STATIC_PATHS = new Set(['/manifest.json', '/favicon.ico']);

function isSafePublicStaticRequest(request) {
  if (request.method !== 'GET') {
    return false;
  }
  if (request.headers.has('authorization')) {
    return false;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return false;
  }
  if (url.pathname.startsWith('/api/')) {
    return false;
  }
  if (url.searchParams.has('sig') || url.searchParams.has('token')) {
    return false;
  }
  if (SAFE_STATIC_PATHS.has(url.pathname)) {
    return true;
  }
  return SAFE_STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  if (!isSafePublicStaticRequest(event.request)) {
    return;
  }

  event.respondWith(
    caches.open(STATIC_CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) {
        return cached;
      }
      const response = await fetch(event.request);
      if (response.ok && response.type === 'basic') {
        void cache.put(event.request, response.clone());
      }
      return response;
    }),
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'Our Universe';
  const body =
    typeof payload.body === 'string' && payload.body
      ? payload.body
      : 'Someone sent you a little love ❤️';
  const data =
    payload && typeof payload.data === 'object' && payload.data !== null ? payload.data : {};

  const gestureRecordId =
    typeof data.gestureRecordId === 'string' ? data.gestureRecordId : null;
  const fallbackUrl = gestureRecordId
    ? `/little-love?received=${encodeURIComponent(gestureRecordId)}`
    : '/little-love';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: typeof payload.icon === 'string' ? payload.icon : '/icons/icon-192.png',
      badge: typeof payload.badge === 'string' ? payload.badge : '/icons/icon-192.png',
      tag: typeof payload.tag === 'string' ? payload.tag : 'our-universe-little-love',
      data: {
        url: typeof data.url === 'string' && data.url ? data.url : fallbackUrl,
        gestureId: typeof data.gestureId === 'string' ? data.gestureId : null,
        gestureRecordId,
        senderId: typeof data.senderId === 'string' ? data.senderId : null,
        recipientId: typeof data.recipientId === 'string' ? data.recipientId : null,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData =
    event.notification.data && typeof event.notification.data === 'object'
      ? event.notification.data
      : {};
  const gestureRecordId =
    typeof notifData.gestureRecordId === 'string' ? notifData.gestureRecordId : null;
  const gestureId = typeof notifData.gestureId === 'string' ? notifData.gestureId : null;
  const rawUrl =
    typeof notifData.url === 'string' && notifData.url
      ? notifData.url
      : gestureRecordId
        ? `/little-love?received=${encodeURIComponent(gestureRecordId)}`
        : '/little-love';
  const targetUrl = new URL(rawUrl, self.location.origin).toString();

  const dedupKey = gestureRecordId || targetUrl;
  const now = Date.now();
  const lastClickedAt = recentNotificationClicks.get(dedupKey) || 0;
  if (now - lastClickedAt < 1500) {
    console.info('[sw] notificationclick deduplicated', { gestureRecordId, targetUrl });
    return;
  }
  recentNotificationClicks.set(dedupKey, now);

  console.info('[sw] notificationclick', { gestureRecordId, gestureId, targetUrl });

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const originClients = clients.filter(
        (c) => typeof c.url === 'string' && c.url.startsWith(self.location.origin),
      );

      if (originClients.length > 0) {
        const primary = originClients[0];
        try {
          primary.postMessage({
            type: 'LITTLE_LOVE_NOTIFICATION_CLICK',
            gestureRecordId,
            gestureId,
            url: targetUrl,
          });
        } catch {
          // Ignore postMessage failure.
        }
        if ('focus' in primary) {
          try {
            await primary.focus();
          } catch {
            // iOS Safari may reject focus() if already foregrounded or transitioning.
          }
        }
        if ('navigate' in primary && primary.url !== targetUrl) {
          try {
            await primary.navigate(targetUrl);
          } catch {
            // iOS Standalone PWAs often do not support client.navigate(); postMessage handles navigation.
          }
        }
        return;
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    }),
  );
});
