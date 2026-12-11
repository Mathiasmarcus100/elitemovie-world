/* EliteMovie World service worker.
   Strategy: automatic updates — HTML and API are network-first so a new
   Vercel deploy is picked up immediately; hashed static assets are
   cache-first. Video/stream/download and Range requests are NEVER cached.
   Bump CACHE_VERSION to force-clear old caches on a breaking change. */
const CACHE_VERSION = 'ew-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(CACHE_VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

// Page tells us "update available — reload now" (user tapped Update).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isVideoOrRange(request) {
  const url = new URL(request.url);
  if (request.headers.has('range')) return true;
  if (url.pathname === '/api/download' || url.pathname === '/api/stream') return true;
  const dest = request.destination;
  if (dest === 'video' || dest === 'audio') return true;
  return /\.(mp4|webm|mov|m3u8|ts|mp3|m4a)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // payments/auth/admin POSTs: always network
  const url = new URL(request.url);

  if (isVideoOrRange(request)) return; // let the browser stream direct

  // Same-origin API: network-first, short runtime cache only for reads used by browse pages.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          if (fresh.ok && (url.pathname === '/api/movies' || url.pathname === '/api/movie-details')) {
            const copy = fresh.clone();
            const cache = await caches.open('ew-v1-api');
            cache.put(request, copy);
          }
          return fresh;
        } catch (err) {
          const cached = await caches.match(request);
          if (cached) return cached;
          throw err;
        }
      })()
    );
    return;
  }

  // Navigations (SPA routes): network-first so new deploys apply at once; offline -> cached shell/offline page.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          const cachedHtml = await caches.match('/index.html');
          if (cachedHtml) return cachedHtml;
          const offline = await caches.match(OFFLINE_URL);
          if (offline) return offline;
          return new Response('You are offline.', { headers: { 'Content-Type': 'text/plain' } });
        }
      })()
    );
    return;
  }

  // Hashed build assets + fonts/icons: cache-first, then network+cache.
  if (
    url.origin === self.location.origin ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh.ok) {
          const copy = fresh.clone();
          const cache = await caches.open(RUNTIME_CACHE);
          cache.put(request, copy);
        }
        return fresh;
      })()
    );
  }
  // Everything else (posters, third-party): default network.
});
