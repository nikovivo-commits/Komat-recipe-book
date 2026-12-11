/* Offline support for the back office. The app comes from the network when it can, so updates arrive straight
   away, and from the cache when the Wi-Fi drops. The numbers themselves live in the database's own offline copy. */
const CACHE = 'komat-office-v13';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'office.css',
  'js/odata.js', 'js/oapp.js', 'js/charts.js', 'js/import.js', 'js/osync.js', 'js/today.js', 'js/sales.js', 'js/ostock.js', 'js/opours.js', 'js/costs.js', 'js/oevents.js', 'js/oadmin.js', 'js/demo.js',
  '../css/app.css', '../floor/floor.css', '../floor/js/fdata.js', '../floor/js/stock.js', '../floor/js/count.js', '../floor/js/hype.js',
  '../vendor/firebase.js', '../firebase-config.js', '../js/core.js', '../js/store.js', '../js/cloud.js', '../js/usage.js', '../js/gestures.js', '../js/motion.js',
  '../assets/brand/logo.png', 'icons/icon-192.png',
];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('komat-office-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com';
  if (url.origin !== location.origin && !font) return;
  if (req.destination === 'image' || font) {
    e.respondWith(caches.open(CACHE).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match(new URL('index.html', self.registration.scope).href) : undefined)).then((r) => r || Response.error())));
});
