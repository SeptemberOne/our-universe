/* eslint-env serviceworker */
const STATIC_CACHE_NAME = 'our-universe-static-v2';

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

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: typeof payload.icon === 'string' ? payload.icon : '/icons/icon-192.png',
      badge: typeof payload.badge === 'string' ? payload.badge : '/icons/icon-192.png',
      tag: typeof payload.tag === 'string' ? payload.tag : 'our-universe-little-love',
      data: {
        url: typeof data.url === 'string' ? data.url : '/little-love',
        gestureId: typeof data.gestureId === 'string' ? data.gestureId : null,
        gestureRecordId: typeof data.gestureRecordId === 'string' ? data.gestureRecordId : null,
      },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/little-love';
  const targetUrl = new URL(rawUrl, self.location.origin).toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin)) {
          if ('focus' in client) {
            await client.focus();
          }
          if ('navigate' in client) {
            await client.navigate(targetUrl);
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    }),
  );
});
