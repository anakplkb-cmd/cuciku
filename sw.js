// Service worker CuciKu: network-first untuk halaman & aset agar pembaruan langsung terlihat,
// dengan cadangan cache saat offline.
const CACHE = 'cuciku-v3';
const ASSETS = [
  './', './index.html', './app.html', './manifest.json',
  './css/style.css', './js/config.js', './js/common.js', './js/db.js', './js/app.js', './js/landing.js', './js/print.js',
  './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Hanya tangani GET dari origin sendiri. Firebase, Firestore, dan CDN tetap langsung ke jaringan.
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((hit) => hit || caches.match('./app.html')))
  );
});
