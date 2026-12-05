const CACHE = 'kzo-v5';

const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './js/bus.js',
  './js/sun.js',
  './js/routes.js',
  './js/telemetry.js',
  './js/spotify.js',
  './js/visualizer.js',
  './js/audio-engine.js',
  './js/app.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.protocol === 'blob:' || url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(respond(event, req));
});

const NETWORK_TIMEOUT_MS = 3000;

// Network first, but never let a weak train connection block a cached copy.
async function respond(event, req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then(async (resp) => {
    if (resp && resp.status === 200 && resp.type === 'basic') {
      await cache.put(req, resp.clone());
    }
    return resp;
  });
  event.waitUntil(network.catch(() => {}));

  // ignoreSearch: the shell is precached without the ?v= suffix used in index.html
  const cached = (await cache.match(req)) ||
    (await cache.match(req, { ignoreSearch: true })) ||
    (req.mode === 'navigate' ? await cache.match('./index.html') : undefined);
  if (!cached) return network;

  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, cached));
  return Promise.race([network.catch(() => cached), timeout]);
}
