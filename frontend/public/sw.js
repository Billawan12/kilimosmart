/* KilimoSmart service worker.
 *
 * Goal: an operator in a place with patchy connectivity can still open the app and see the last data
 * they loaded. Nothing is ever sent from here, and only GET requests are touched.
 *  - App files (the page, scripts, styles, fonts, icons): kept after the first visit, so the app opens offline.
 *  - Data from /api/: always asked of the network first. Only if the network is unreachable is the last
 *    saved copy shown. An answer such as "not signed in" or "not allowed" is never replaced by a saved copy.
 * The page deletes the saved data when anyone signs in or out, so the next person never sees it.
 */
const SHELL = 'kilimosmart-shell-v1'
const DATA = 'kilimosmart-data'
const PRECACHE = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('kilimosmart-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// Saved data is filed under the signed-in session, so a copy made for one person is never handed to another.
const keyFor = (req, url) => new Request(`${self.location.origin}/__saved/${encodeURIComponent((req.headers.get('Authorization') || 'none').slice(-16))}${url.pathname}${url.search}`)

const offlineJson = () => new Response(JSON.stringify({ detail: 'You are offline and this page has not been opened before.' }), { status: 503, headers: { 'Content-Type': 'application/json' } })

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/api/')) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req)
        if (res.ok) { const copy = res.clone(); caches.open(DATA).then((c) => c.put(keyFor(req, url), copy)).catch(() => {}) }
        return res
      } catch {
        const hit = await caches.open(DATA).then((c) => c.match(keyFor(req, url)))
        return hit || offlineJson()
      }
    })())
    return
  }

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/').then((r) => r || new Response('You are offline.', { status: 503 }))))
    return
  }

  // Scripts, styles, fonts and icons: the copy on the phone is used straight away and refreshed in the background.
  e.respondWith(caches.open(SHELL).then(async (c) => {
    const hit = await c.match(req)
    const net = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res }).catch(() => hit)
    return hit || net
  }))
})
