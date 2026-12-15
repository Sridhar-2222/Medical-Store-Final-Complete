'use strict';
/* Receives files shared from other apps (WhatsApp → Share → Bharose) and hands
 * them to the page through the "bharose-share" cache. Nothing else is cached:
 * every other request goes straight to the network. */
const SHARE_CACHE = 'bharose-share';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  event.respondWith((async () => {
    try {
      const form = await event.request.formData();
      const cache = await caches.open(SHARE_CACHE);
      for (const k of await cache.keys()) await cache.delete(k);
      const files = form.getAll('file').filter((f) => f && typeof f !== 'string').slice(0, 50);
      let i = 0;
      for (const f of files) {
        await cache.put(new Request(`./shared/${Date.now()}-${i++}`), new Response(f, {
          headers: f.type ? { 'content-type': f.type, 'x-name': encodeURIComponent(f.name || 'file') } : { 'x-name': encodeURIComponent(f.name || 'file') },
        }));
      }
    } catch (e) { /* fall through to the app */ }
    return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
  })());
});
