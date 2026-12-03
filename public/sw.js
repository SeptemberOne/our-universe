/* eslint-env serviceworker */
const STATIC_CACHE_NAME = 'our-universe-static-v1';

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
