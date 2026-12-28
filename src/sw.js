// Keeps one version of the app for use with no internet. scripts/site.py fills in the version and the files.
const VERSION = 'dev';
const FILES = {};
const CACHE = 'fgc-lab-' + VERSION;
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
// All of one version or none of it: a file that isn't the one released fails the install, and the old copy stays.
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(Object.entries(FILES).map(async ([name, hash]) => {
    const got = await fetch(name, { cache: 'reload' });
    if (!got.ok || hex(await crypto.subtle.digest('SHA-256', await got.clone().arrayBuffer())) !== hash) throw new Error(name);
    await cache.put(name, got);
  }));
})()));
// A new version waits until the app is next opened, so a page is never half old and half new.
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('fgc-lab-') && key !== CACHE) await caches.delete(key);
})()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(event.request.mode === 'navigate' && url.pathname.endsWith('/') ? 'index.html' : event.request, { ignoreSearch: true });
    return kept || fetch(event.request);
  })());
});
