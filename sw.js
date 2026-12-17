// Service Worker: hält die App offline verfügbar. Bei Änderungen VERSION erhöhen.
const VERSION = 'leitstern-v84';
const FILES = ['./', './index.html', './style.css', './app.js', './ics.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Netzwerk zuerst (damit Updates sofort ankommen), sonst Cache.
// cache: 'no-cache' fragt immer beim Server nach, statt eine alte Kopie aus dem Browser-Cache zu nehmen.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then(res => {
        const copy = res.clone();
        caches.open(VERSION).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});

// Klick auf eine Pomodoro-Benachrichtigung: Leitstern in den Vordergrund holen
self.addEventListener('notificationclick', e => {
  // Die Mitteilung zur laufenden Aufgabe bleibt stehen, bis der Timer stoppt
  if (e.notification.tag !== 'leitstern-aktiv') e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list[0];
    if (c) return c.focus();
    return self.clients.openWindow('./#fokus');
  }));
});
