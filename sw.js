// Keeps the whole app on the phone, so it works without signal.
// Online it always fetches the newest version first.
const CACHE = 'jerez-1';
const FILES = ['./', 'style.css', 'theme.css', 'fonts/figtree.woff2', 'fonts/young-serif.woff2', 'img/flower.svg', 'img/sprig.svg', 'img/sprig-dark.svg', 'img/ring.svg', 'app.js', 'data.js', 'leaflet.js', 'leaflet.css', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', 'img/arenal1.jpg', 'img/arenal2.jpg', 'img/asuncion1.jpg', 'img/asuncion2.jpg', 'img/cathedral1.jpg', 'img/cathedral2.jpg', 'img/cristina1.jpg', 'img/cristina2.jpg', 'img/lunch1.jpg', 'img/lunch2.jpg', 'img/map-detail.jpg', 'img/map-wide.jpg', 'img/map.jpg', 'img/mateo1.jpg', 'img/mateo2.jpg', 'img/miguel1.jpg', 'img/miguel2.jpg', 'img/santiago1.jpg', 'img/santiago2.jpg', 'img/station1.jpg', 'img/station2.jpg'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))) });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin) || e.request.url.includes('?fresh=')) return;   // ?fresh= asks the network only
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) } return r }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
