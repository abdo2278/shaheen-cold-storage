/*
 * The service worker (plan section 4.1: the shell must open with no network).
 *
 * Hand-written rather than Workbox: there are three files to cache and one
 * navigation route, and a generated worker would hide the one behaviour that
 * matters here, which is that the app opens at all inside a cold room with no
 * signal. The dispatch data itself never comes from the cache; it comes from the
 * outbox in IndexedDB (web/src/outbox.ts).
 */
const CACHE = 'shaheen-shell-v1'
const SHELL = ['/', '/index.html', '/manifest.webmanifest']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  // The API is never cached: a stale quantity is worse than no answer.
  if (new URL(request.url).pathname.startsWith('/api/')) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
          return response
        })
        .catch(() => caches.match('/index.html'))
    }),
  )
})
