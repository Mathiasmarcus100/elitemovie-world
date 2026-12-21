/* EliteMovie World service worker.
   Strategy: automatic updates — HTML and API are network-first so a new
   Vercel deploy is picked up immediately; hashed static assets are
   cache-first. Video/stream/download and Range requests are NEVER cached.
   Bump CACHE_VERSION to force-clear old caches on a breaking change. */
// ew-v3 (2026-12-13): force-clear pre-fix caches. PC browsers stuck on an
// older bundle ("PC refused to load, phone fine") keep serving stale JS/API
// cache-first; bumping the version makes activate delete every ew-v2 cache
// and the new worker precache the current shell.
const CACHE_VERSION = 'ew-v4';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const OFFLINE_URL = '/offline.html';
const PRECACHE = [OFFLINE_URL, '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // Cache each URL independently: one 404 must never fail the whole install.
      await Promise.allSettled([
        ...PRECACHE.map((u) => cache.add(u)),
        // Cache the app shell so a later network hiccup can fall back to the
        // real app instead of the offline page. Best-effort only.
        fetch('/index.html').then(async (res) => {
          if (res.ok) await cache.put('/index.html', res.clone());
        }).catch(() => {}),
      ]);
      await self.skipWaiting();
    })()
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
            const cache = await caches.open(`${CACHE_VERSION}-api`);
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

  // Navigations (SPA routes): network-first so new deploys apply at once.
  // On failure: retry once (transient PC network hiccups are common), then
  // fall back to the cached app shell. The offline page is a LAST resort only
  // when nothing is cached yet — never the first response to a blip.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const fresh = await fetch(request, { cache: 'no-store' });
            if (fresh.ok) {
              // Keep the cached shell fresh for offline fallback (SPA shell is
              // the same for every route).
              try { await cache.put('/index.html', fresh.clone()); } catch { /* quota */ }
            }
            return fresh;
          } catch {
            if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
          }
        }
        const cachedHtml = await caches.match('/index.html');
        if (cachedHtml) return cachedHtml;
        const offline = await caches.match(OFFLINE_URL);
        if (offline) return offline;
        return new Response('You are offline.', { headers: { 'Content-Type': 'text/plain' } });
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
