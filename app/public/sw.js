const CACHE_NAME = 'brief-2026.12.26.19';
const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/apple-touch-icon.png',
  '/favicon-64x64.png',
  '/favicon-32x32.png',
  '/favicon.svg',
  '/favicon.ico',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-512-maskable.png',
];

function fetchWithTimeout(input, init, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(input, { ...(init || {}), signal: ctrl.signal }).finally(() =>
    clearTimeout(timer),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL.map((url) =>
            fetchWithTimeout(url, { cache: 'no-cache' }, 5000)
              .then((res) => {
                if (res && res.ok) return cache.put(url, res);
              })
              .catch(() => {}),
          ),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && (k.startsWith('brief-') || k.startsWith('today-v2-')))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isValidAssetResponse(pathname, res) {
  if (!res || !res.ok || res.type !== 'basic') return false;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  // Never cache Cloudflare Pages SPA fallback HTML under a JS/CSS asset URL.
  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) {
    return ct.includes('javascript') || ct.includes('ecmascript');
  }
  if (pathname.endsWith('.css')) {
    return ct.includes('text/css');
  }
  return !ct.includes('text/html');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation / HTML: Network-first with timeout, falling back to cached shell.
  if (
    req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html')
  ) {
    event.respondWith(
      fetchWithTimeout(req.url, { cache: 'no-cache', credentials: 'same-origin' }, 4000)
        .then((res) => {
          if (res && res.ok && !res.redirected) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          }
          if (res && res.redirected) return Response.redirect(res.url, 302);
          return res;
        })
        .catch(() =>
          caches
            .match('/index.html')
            .then((cached) => cached || caches.match('/') || fetch(req)),
        ),
    );
    return;
  }

  // Immutable Vite hashed bundles: Cache-first only for valid non-HTML MIME responses.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached && isValidAssetResponse(url.pathname, cached)) return cached;
        if (cached) caches.open(CACHE_NAME).then((cache) => cache.delete(req));
        return fetch(req).then((res) => {
          if (isValidAssetResponse(url.pathname, res)) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
            return res;
          }
          // Reject SPA fallback HTML returned for a superseded hashed bundle.
          return new Response('', { status: 404, statusText: 'Asset Superseded' });
        });
      }),
    );
    return;
  }

  // Other same-origin static assets (icons, manifest): Stale-while-revalidate.
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
