/* Garde toute l'application sur le téléphone. VERSION et FICHIERS sont remplis par outils/construire-web.py. */
var VERSION = '9fa39b2b9863', FICHIERS = ["./", "app.js", "duel-regles.js", "duel.js", "icone-180.png", "icone-192.png", "icone-512.png", "index.html", "installation.js", "liaison-web.js", "manifest.webmanifest", "peerjs.min.js", "polices.css", "qrcode.js", "regles.js", "serveur.js", "sons.js", "style.css", "web.css"];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open('portau-' + VERSION).then(function (c) {
    return c.addAll(FICHIERS.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (l) {
    return Promise.all(l.filter(function (n) { return n.indexOf('portau-') === 0 && n !== 'portau-' + VERSION; }).map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || fetch(e.request); }));
});
