// Keeps the phone page's own files on the phone, so after the first load it opens with no internet.
// It only ever asks for files from the page's own site and leaves every other request alone.
// This file sits beside phone.html (not in phone/) because a service worker can only look after pages
// in its own folder or below. The page registers it with the page's own address as the scope.
const CACHE = 'glitch-cam-v3';
const PAGE = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = await fetch(PAGE);
      if (!page.ok) throw new Error('The page could not be loaded.');
      const html = await page.clone().text();
      await cache.put(PAGE, page);
      // every file the built page names: its script, styles, manifest and icon
      const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((found) => new URL(found[1], PAGE))
        .filter((url) => url.origin === self.location.origin)
        .map((url) => url.href);
      await cache.addAll(files);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('glitch-cam-') && name !== CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // only Glitch Cam's own page is kept as "the page": opening any other page of the site
      // (the face test page) must never replace it.
      if (request.mode === 'navigate' && new URL(request.url).pathname !== new URL(PAGE).pathname) return fetch(request);
      if (request.mode === 'navigate') {
        // the page itself: the newest copy when there is internet, the kept copy when there is none.
        // no-cache makes the browser ask the site every time instead of reusing its own 10-minute copy.
        try {
          const fresh = await fetch(request.url, { cache: 'no-cache' });
          if (fresh.ok) await cache.put(PAGE, fresh.clone());
          return fresh;
        } catch {
          return (await cache.match(PAGE)) || Response.error();
        }
      }
      const kept = await cache.match(request);
      if (kept) return kept;
      const fresh = await fetch(request);
      if (fresh.ok) await cache.put(request, fresh.clone());
      return fresh;
    })(),
  );
});
