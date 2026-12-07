// Kostra aplikace pro cestu bez signálu. Výškové dlaždice má vlastní mezipaměť 'kzo2-tiles' (worker).
const CACHE = 'kzo-shell-18';

const SHELL = [
  './', './index.html', './style.css', './manifest.json',
  './core/bus.js', './core/sun.js', './core/routes.js', './core/telemetry.js',
  './src/main.js', './src/view.js', './src/sound.js', './src/world.js', './src/geo.js', './src/terrain-worker.js', './src/cinema.js', './src/dil.js', './src/narrator.js', './src/radio.js', './src/prestavka/blokovka.js', './src/prestavka/dnes.js', './src/prestavka/evoluce.js', './src/prestavka/fermi.js', './src/prestavka/index.js', './src/prestavka/kolo.js', './src/prestavka/kolonie.js', './src/prestavka/laborator.js', './src/prestavka/loviste.js', './src/prestavka/modular.js', './src/prestavka/muzeum.js', './src/prestavka/pribeh.js', './src/prestavka/pripady.js', './src/prestavka/rytmus.js', './src/prestavka/seznam.js', './src/prestavka/spojeni.js', './src/prestavka/svety.js', './src/prestavka/util.js', './src/prestavka/zvuk.js',
  './src/deska/endless.js', './src/deska/arc.js', './src/deska/composer.js', './src/deska/journey.js', './src/deska/live.js', './src/deska/instruments.js',
  './assets/land.geojson',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  // Mažeme jen staré kostry; stažená krajina zůstává
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && /^(kzo-shell-|kzo-v)/.test(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(respond(event, req));
});

// Síť má přednost, ale slabý signál ve vlaku nesmí blokovat uloženou kopii.
async function respond(event, req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req, { cache: 'no-cache' }).then(async res => {
    if (res.status === 200 && res.type === 'basic') await cache.put(req, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  const path = new URL(req.url).pathname;
  const cached = (await cache.match(req, { ignoreSearch: true })) ||
    (req.mode === 'navigate' && !path.includes('/v1/') && !path.includes('/docs/') ? await cache.match('./index.html') : undefined);
  if (!cached) return network;
  const timeout = new Promise(resolve => setTimeout(resolve, 3000, cached));
  return Promise.race([network.catch(() => cached), timeout]);
}
