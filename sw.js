// The ONE service worker for the whole app.
// Bump CACHE_VERSION whenever any file changes, so users get the new files.
const CACHE_VERSION = 'v0.2.0';
const CACHE_PREFIX = 'community-apps-';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

// Every file the shell and each real app needs. Paths are relative to this
// file, so the app works from a subfolder host (GitHub Pages /<repo>/).
// apps/_template/ is a builder starter, not a user app: never list it here.
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/common.css',
  './css/menu.css',
  './js/theme.js',
  './js/menu.js',
  './js/changelog.js',
  './js/whatsnew-card.js',
  './js/app.js',
  './whatsnew/',
  './whatsnew/index.html',
  './whatsnew/whatsnew.css',
  './whatsnew/whatsnew.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './apps/focus-timer/',
  './apps/focus-timer/index.html',
  './apps/focus-timer/template.css',
  './apps/focus-timer/logic.js',
  './apps/focus-timer/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
  );
});

// SKIP_WAITING: the page asks for this only when the user taps "Reload" on the banner.
// GET_VERSION: the menu footer shows which version is really cached.
self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') self.skipWaiting();
  if (type === 'GET_VERSION' && event.ports[0]) event.ports[0].postMessage({ version: CACHE_VERSION });
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(handle(req, url));
});

async function handle(req, url) {
  const cache = await caches.open(CACHE_NAME);
  // Cache-first. ignoreSearch so "?x=1" still hits the precached page.
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;

  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (err) {
    if (req.mode === 'navigate') {
      // Offline navigation fallback: try "<dir>/index.html", then the menu.
      const dirIndex = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname + '/';
      const fallback = await cache.match(dirIndex, { ignoreSearch: true });
      if (fallback) return fallback;
      if (await cache.match('./')) return Response.redirect(new URL('./', self.registration.scope).href, 302);
    }
    throw err;
  }
}
