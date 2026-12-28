// The app no longer keeps an offline copy. This only removes the one an earlier version stored, and itself.
// It stays published: a phone may not visit for months. Nothing is reloaded, so nothing you are doing is lost.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('fgc-lab-')) await caches.delete(key);
  await self.registration.unregister();
})()));
