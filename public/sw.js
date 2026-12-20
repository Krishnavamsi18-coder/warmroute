// WarmRoute service worker: app-shell caching + offline fallback page (112 + cached shelter list).
// Bump CACHE when the caching rules change; activate() deletes every other cache.
const CACHE = 'warmroute-v2';
const SHELL = ['/offline.html', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache API, auth or map traffic
  if (req.mode === 'navigate') {
    // Network first: a new deploy is always picked up; offline gets the 112 page.
    e.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }
  // Hashed build assets never change, so cache-first is safe, but only for successful responses:
  // caching a 404 for a chunk would break that page until the cache is cleared.
  if (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
  }
});
