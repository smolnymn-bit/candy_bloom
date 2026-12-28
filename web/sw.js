/* Candy Bloom Online app shell. API traffic is never cached. */
const CACHE_NAME = 'candy-bloom-render-shell-v21';
const APP_SHELL = [
  './', './index.html', './manifest.webmanifest', './sw.js',
  './src/styles.css', './src/online.css', './src/engine.js', './src/art.js',
  './src/audio.js', './src/quests.js', './src/game.js', './src/online.js', './src/render-host.js', './src/pwa.js', './src/qrcode.js',
  './public/assets/candy-world.jpg', './public/assets/candy-world-dark.jpg', './public/assets/fredoka-bold.ttf',
  './public/assets/icon-192.png', './public/assets/icon-512.png', './public/assets/icon.svg',
  './public/assets/maskable-192.png', './public/assets/maskable-512.png',
  './public/assets/nunito-black.ttf', './public/assets/nunito-bold.ttf', './public/assets/nunito-regular.ttf'
];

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
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put('./index.html', response.clone()));
      return response;
    }).catch(() => caches.match('./index.html').then(response => response || caches.match('./'))));
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
    return response;
  })));
});
