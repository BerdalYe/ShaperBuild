// The web version without internet (tools/build-web.mjs fills in the two
// names below). Every file is kept on the device on the first visit. A newer
// version is fetched next to it and takes over when the app starts again, so
// files of two versions never mix.
const VERSION = '{{version}}';
const FILES = ['{{files}}'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      // Past the browser's own cache, which may still have the old files.
      await cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('shaperbuild-') && name !== VERSION) await caches.delete(name);
    })(),
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'use now') self.skipWaiting();
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // (the account server)
  const page = e.request.mode === 'navigate' && url.href.split(/[?#]/)[0] === self.registration.scope;
  e.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      return (await cache.match(page ? './' : e.request, { ignoreSearch: page })) || fetch(e.request);
    })(),
  );
});
