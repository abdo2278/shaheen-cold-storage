/*
 * The service worker (plan section 4.1: the shell must open with no network).
 *
 * Hand-written rather than Workbox: there are a handful of files to cache and
 * one navigation route, and a generated worker would hide the one behaviour
 * that matters here, which is that the app opens at all inside a cold room with
 * no signal. The dispatch data itself never comes from the cache; it comes from
 * the outbox in IndexedDB (web/src/outbox.ts).
 */
const CACHE = 'shaheen-shell-v3'
/*
 * The shell is the page, the manifest, the font stylesheet and the three font
 * files beside it. The fonts are here because a cold room has no internet: the
 * screen and the printed sheet have to read the same face with the radio off,
 * and a font fetched at runtime is only cached after a load that already had
 * the network. Bump CACHE when any of them changes: a phone keeps the shell it
 * installed until the cache name moves.
 */
const SHELL = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/fonts/cairo.css',
  '/fonts/cairo-arabic.woff2',
  '/fonts/cairo-latin.woff2',
  '/fonts/cairo-latin-ext.woff2',
]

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

  const url = new URL(request.url)
  // Only handle same-origin requests, and never cache the API: a stale quantity
  // is worse than no answer.
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  /*
   * A navigation is the app asking for itself, so it goes to the network first.
   * Only healthy (2xx) responses replace the cached shell so a transient 502/503
   * during a restart never poisons offline launch.
   */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy))
          }
          return response
        })
        .catch(() =>
          caches
            .match('/index.html')
            .then((cached) => cached || caches.match('/'))
            .then((cached) => cached || Response.error()),
        ),
    )
    return
  }

  // Static assets (JS, CSS, fonts, images): cache-first, only caching valid 2xx
  // same-origin responses, and failing cleanly (never returning index.html for a
  // script or stylesheet request).
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => Response.error())
    }),
  )
})
