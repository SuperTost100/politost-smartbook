// Offline cache for the reader. The build replaces the next two lines (src/lib/serviceWorkerStamp.ts),
// so each deploy ships a different sw.js: the browser installs it, it caches that build's
// index.html and entry files, and on activation it deletes the caches of earlier builds.
const BUILD = 'dev';
const BUILD_ASSETS = [];

const PREFIX = 'smartbook-';
const CACHE = `${PREFIX}${BUILD}`;
// The app can live in a subfolder (/reader/), so every path is relative to the worker's scope.
const BASE = new URL(self.registration.scope).pathname;
const PRECACHE = [
  '',
  'manifest.webmanifest',
  'logo.svg',
  'favicon.svg',
  'apple-touch-icon.png',
  'favicon-32x32.png',
  'favicon-16x16.png',
  'icon-192.png',
  'icon-512.png',
  ...BUILD_ASSETS,
].map((path) => BASE + path);

self.addEventListener('install', (event) => {
  // `reload` skips the HTTP cache, so index.html is the one this worker's build shipped with.
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Only this app's caches: other pages on the same origin may keep their own.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

// A host may send `Vary: Origin` (vite preview does). Module scripts are requested with an Origin
// header and the precache without one, so a lookup that honoured Vary would miss them offline.
const MATCH = { ignoreVary: true };

const isAsset = (url) =>
  url.origin === self.location.origin
  && url.pathname.startsWith(BASE)
  && (PRECACHE.includes(url.pathname) || url.pathname.slice(BASE.length).startsWith('assets/'));

// The page loads its first files before this worker controls it. It sends their URLs here once
// the worker is ready (src/lib/registerServiceWorker.ts), so a book opened on the first visit
// also opens offline later.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache-loaded' || !Array.isArray(event.data.urls)) return;
  const urls = event.data.urls.filter((u) => typeof u === 'string' && isAsset(new URL(u)));
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(urls.map(async (u) => {
        if (await cache.match(u, MATCH)) return;
        const response = await fetch(u).catch(() => null);
        if (response?.ok) await cache.put(u, response);
      })),
    ),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  const path = url.pathname.slice(BASE.length);
  if (path.startsWith('api') || path.startsWith('users') || path.startsWith('auth')) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE);
        return (await cache.match(BASE, MATCH)) ?? Response.error();
      }),
    );
    return;
  }

  if (!isAsset(url)) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, MATCH);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) void cache.put(request, response.clone());
      return response;
    }),
  );
});
