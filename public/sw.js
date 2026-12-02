// Network-first service worker: always try the latest version from GitHub Pages,
// fall back to the cached copy so the app opens offline from the Home Screen.
const CACHE = 'flowbudget-v2';
const CORE = ['./', './index.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // always straight from the network
  const isPage = req.mode === 'navigate';
  e.respondWith(
    // no-store skips the browser's 10-minute HTTP cache, so a new version shows on the next open
    fetch(isPage ? new Request(req.url, { cache: 'no-store', credentials: 'same-origin' }) : req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(isPage ? './index.html' : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(isPage ? './index.html' : req).then((r) => r || caches.match('./')))
  );
});
