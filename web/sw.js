/* Candy Bloom Render app shell. API traffic is never cached. */
const CACHE_NAME = 'candy-bloom-render-shell-v27';
const HARD_RELOAD_PARAM = '_pwa_reload';
const APP_SHELL = [
  './', './index.html', './manifest.webmanifest', './sw.js',
  './src/styles.css', './src/online.css', './src/engine.js', './src/art.js',
  './src/audio.js', './src/quests.js', './src/layout.js', './src/game.js', './src/online.js', './src/render-host.js', './src/pwa.js', './src/qrcode.js',
  './public/assets/candy-world.jpg', './public/assets/candy-world-dark.jpg', './public/assets/fredoka-bold.ttf',
  './public/assets/icon-192.png', './public/assets/icon-512.png', './public/assets/icon.svg',
  './public/assets/maskable-192.png', './public/assets/maskable-512.png',
  './public/assets/nunito-black.ttf', './public/assets/nunito-bold.ttf', './public/assets/nunito-regular.ttf'
];

async function cacheShell(response) {
  if (!response.ok) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put('./index.html', response.clone());
  await cache.put('./', response.clone());
}

async function networkNavigation(request) {
  // A hard reload explicitly bypasses both HTTP and service-worker caches.
  const response = await fetch(request, {cache:'reload'});
  await cacheShell(response);
  return response;
}

async function cachedNavigation(request) {
  const cached = await caches.match('./index.html') || await caches.match('./');
  if (cached) return cached;
  try {
    return await networkNavigation(request);
  } catch (error) {
    const fallback = await caches.match('./index.html') || await caches.match('./');
    if (fallback) return fallback;
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(url.searchParams.has(HARD_RELOAD_PARAM) ? networkNavigation(request) : cachedNavigation(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});
