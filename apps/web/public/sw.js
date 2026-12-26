const CACHE = 'krikbuzz-shell-evaluator-focus-1';
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) =>
        (async () => {
          await c.addAll(['/', '/manifest.webmanifest', '/icon.svg']);
          const html = await (await c.match('/')).text();
          const assets = [
            ...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
          ].map((m) => m[1]);
          await Promise.allSettled([...new Set(assets)].map((a) => c.add(a)));
        })(),
      )
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('krikbuzz-shell-') && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (
    u.pathname.startsWith('/auth/') ||
    u.pathname.startsWith('/admin') ||
    /^\/(api|kb-api|socket\.io)(\/|$)/.test(u.pathname)
  )
    return;
  if (
    e.request.method !== 'GET' ||
    u.origin !== self.location.origin ||
    (!e.request.mode.includes('navigate') &&
      !u.pathname.startsWith('/_next/static/') &&
      !['/manifest.webmanifest', '/icon.svg'].includes(u.pathname))
  )
    return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const clone = r.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, clone)));
        }
        return r;
      })
      .catch(() =>
        caches
          .match(e.request)
          .then(
            (r) =>
              r || (e.request.mode === 'navigate' ? caches.match('/') : Response.error()),
          ),
      ),
  );
});
self.addEventListener('push', (e) => {
  let data = { title: 'Krikbuzz Live', body: 'Cricket update' };
  try {
    data = e.data.json();
  } catch {}
  e.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icon.svg',
      tag: data.tag || 'krikbuzz-cricket',
    }),
  );
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow('/'));
});
