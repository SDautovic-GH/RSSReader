const CACHE_NAME = 'rss-reader-v654';
const APP_SHELL = [
    './index.html',
    './manifest.webmanifest',
    './apple-touch-icon.png?v=578',
    './favicon-64x64.png?v=578',
    './favicon-32x32.png?v=578',
    './favicon.svg?v=578',
    './favicon.ico?v=578',
    './icon-192.png?v=578',
    './icon-512.png?v=578'
];
const APP_SHELL_SET = new Set(APP_SHELL);
const EXTERNAL_ASSETS = [
    'https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js'
];
const STATIC_CDN_HOSTS = new Set([
    'cdnjs.cloudflare.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com'
]);

function fetchWithTimeout(input, init, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    return fetch(input, { ...(init || {}), signal: ctrl.signal })
        .finally(() => clearTimeout(timer));
}

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => {
            return Promise.allSettled(
                [...APP_SHELL, ...EXTERNAL_ASSETS].map(url =>
                    fetchWithTimeout(url, APP_SHELL_SET.has(url) ? { cache: 'no-cache' } : undefined, 5000)
                        .then(res => { if (res && res.ok) return cache.put(url, res); })
                        .catch(() => { })
                )
            );
        }).then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(
                keys.filter(k => k !== CACHE_NAME && k.startsWith('rss-reader-'))
                    .map(k => caches.delete(k))
            )
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);

    // Only cache same-origin app shell / static files and explicit static CDN hosts.
    // All RSS feeds, proxies, Bluesky, Firebase, and media go straight to network.
    const isSameOrigin = url.origin === self.location.origin;
    const isStaticCdn = STATIC_CDN_HOSTS.has(url.hostname);
    if (!isSameOrigin && !isStaticCdn) return;

    // Navigation / HTML: Network-first with a 4s timeout so a stalled connection falls back
    // immediately to the cached shell instead of hanging on a blank screen.
    if (isSameOrigin && (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html'))) {
        event.respondWith(
            fetchWithTimeout(req.url, { cache: 'no-cache', credentials: 'same-origin' }, 4000).then(res => {
                if (res && res.ok && !res.redirected) {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then(c => c.put('./index.html', clone));
                }
                if (res && res.redirected) return Response.redirect(res.url, 302);
                return res;
            }).catch(() => caches.match('./index.html').then(r => r || caches.match(req) || fetch(req)))
        );
        return;
    }

    // Static app shell & CDN assets: Stale-while-revalidate
    event.respondWith(
        caches.match(req).then(cached => {
            const networkFetch = fetch(req).then(res => {
                if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
                    const clone = res.clone();
                    caches.open(CACHE_NAME).then(c => c.put(req, clone));
                }
                return res;
            }).catch(() => cached);
            return cached || networkFetch;
        })
    );
});
