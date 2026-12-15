/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision?: string | null }>;
};

// Take over immediately on deploy instead of staying in "waiting" while an old
// precached bundle keeps serving stale assets.
self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Remove outdated precaches and precache the current app shell.
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// Web Push: mentor/member notifications delivered by the OS even when the
// browser/PWA is closed.
self.addEventListener('push', (event) => {
  let payload: { title?: string; body?: string; url?: string; icon?: string } = {};
  try {
    payload = event.data ? (event.data.json() as typeof payload) : {};
  } catch {
    payload = { body: event.data?.text() };
  }
  const title = payload.title ?? 'LYNQQ';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body ?? '',
      icon: payload.icon ?? '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: { url: payload.url ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { url?: string } | undefined)?.url ?? '/';
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if ('focus' in client) {
          await client.focus();
          if ('navigate' in client) {
            await client.navigate(url).catch(() => undefined);
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
