/* eslint-env serviceworker */
const STATIC_CACHE_NAME = 'our-universe-static-v4';
const PENDING_CLICK_CACHE = 'our-universe-pending-click-v1';
const PENDING_CLICK_URL = '/__pending_little_love_click__';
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
            .filter((key) => key !== STATIC_CACHE_NAME && key !== PENDING_CLICK_CACHE)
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
  const gestureId = typeof data.gestureId === 'string' ? data.gestureId : null;
  const fallbackUrl = gestureRecordId
    ? `/little-love?received=${encodeURIComponent(gestureRecordId)}`
    : '/little-love';
  const resolvedUrl =
    typeof data.url === 'string' && data.url ? data.url : fallbackUrl;

  console.info('[sw] push_received', {
    hasData: Boolean(event.data),
    gestureRecordId,
    gestureId,
    url: resolvedUrl,
  });

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: typeof payload.icon === 'string' ? payload.icon : '/icons/icon-192.png',
      badge: typeof payload.badge === 'string' ? payload.badge : '/icons/icon-192.png',
      tag: typeof payload.tag === 'string' ? payload.tag : 'our-universe-little-love',
      data: {
        url: resolvedUrl,
        gestureId,
        gestureRecordId,
        senderId: typeof data.senderId === 'string' ? data.senderId : null,
        recipientId: typeof data.recipientId === 'string' ? data.recipientId : null,
      },
    }),
  );
});

async function persistPendingNotificationClick(record) {
  try {
    const cache = await caches.open(PENDING_CLICK_CACHE);
    await cache.put(
      PENDING_CLICK_URL,
      new Response(JSON.stringify(record), {
        headers: { 'content-type': 'application/json' },
      }),
    );
    console.info('[sw] pending_cache_write', {
      ok: true,
      gestureRecordId: record.gestureRecordId,
    });
    return true;
  } catch (err) {
    console.warn('[sw] pending_cache_write', {
      ok: false,
      gestureRecordId: record.gestureRecordId,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const notifData =
    event.notification.data && typeof event.notification.data === 'object'
      ? event.notification.data
      : {};
  const gestureRecordId =
    typeof notifData.gestureRecordId === 'string' && notifData.gestureRecordId.trim()
      ? notifData.gestureRecordId.trim()
      : null;
  const gestureId = typeof notifData.gestureId === 'string' ? notifData.gestureId : null;
  const rawUrl =
    typeof notifData.url === 'string' && notifData.url
      ? notifData.url
      : gestureRecordId
        ? `/little-love?received=${encodeURIComponent(gestureRecordId)}`
        : '/little-love';
  const targetUrl = new URL(rawUrl, self.location.origin).toString();

  console.info('[sw] notificationclick_fired', {
    hasNotificationData: Boolean(event.notification.data),
    gestureRecordId,
    gestureId,
    targetUrl,
  });

  const dedupKey = gestureRecordId || targetUrl;
  const now = Date.now();
  const lastClickedAt = recentNotificationClicks.get(dedupKey) || 0;
  if (now - lastClickedAt < 1500) {
    console.info('[sw] notificationclick_deduplicated', { gestureRecordId, targetUrl });
    return;
  }
  recentNotificationClicks.set(dedupKey, now);

  event.waitUntil(
    (async () => {
      const pendingCacheSaved = await persistPendingNotificationClick({
        gestureRecordId,
        gestureId,
        url: targetUrl,
        clickedAt: now,
      });

      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      const originClients = clients.filter(
        (c) => typeof c.url === 'string' && c.url.startsWith(self.location.origin),
      );

      let postMessageOk = false;
      let focusOk = false;
      let usedOpenWindow = false;

      if (originClients.length > 0) {
        for (const client of originClients) {
          try {
            client.postMessage({
              type: 'LITTLE_LOVE_NOTIFICATION_CLICK',
              gestureRecordId,
              gestureId,
              url: targetUrl,
            });
            postMessageOk = true;
          } catch {
            // Ignore postMessage failure on suspended client; Cache Storage handoff remains intact.
          }
        }

        const primary = originClients[0];
        if ('focus' in primary) {
          try {
            await primary.focus();
            focusOk = true;
          } catch {
            // iOS Safari may reject focus() during transition.
          }
        }
        // Do NOT call primary.navigate(targetUrl) when an origin client exists:
        // on iOS Safari/PWA, client.navigate() triggers a conflicting hard reload
        // that races with postMessage and visibilitychange recovery.
      } else if (self.clients.openWindow) {
        try {
          await self.clients.openWindow(targetUrl);
          usedOpenWindow = true;
        } catch {
          // Ignore openWindow errors.
        }
      }

      console.info('[sw] notificationclick_handled', {
        hasNotificationData: Boolean(event.notification.data),
        gestureRecordId,
        gestureId,
        targetUrl,
        allClientCount: clients.length,
        clientCount: originClients.length,
        pendingCacheSaved,
        postMessageOk,
        focusOk,
        usedOpenWindow,
        skippedNavigate: originClients.length > 0,
      });
    })(),
  );
});
