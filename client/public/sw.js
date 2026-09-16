/*
 * The service worker. **It caches nothing, and that is the design, not an omission.** (13c, PHASE4 §6.2)
 *
 * Why there is no cache
 * ---------------------
 * The app is served from 127.0.0.1 by the process that holds the journal. There is no network latency to
 * hide, and with the server down there is no journal to show — the data is not in the browser. So a cache
 * buys nothing, and it risks the one outcome that matters: **him looking at a stale build of his own
 * journal after an update**, with no sign that it is stale. Do not "improve" this into an offline cache,
 * a precache, or a stale-while-revalidate. `client/app/pwa.test.ts` fails if `caches.open`, `.put` or
 * `.addAll` appear here.
 *
 * Why it exists at all
 * --------------------
 * For the install. Chrome's criteria have moved across versions, so it was checked on 13c rather than
 * assumed (ARCHITECTURE.md D-198): with this worker and **no fetch handler**, Chrome 152 reported no
 * installability errors and fired `beforeinstallprompt`. A fetch handler is therefore not needed for the
 * install. If a later Chrome demands one, the most it may do is answer a *navigation* when the network
 * fails — never an app asset, never `/media`.
 *
 * What it does
 * ------------
 * - install: take over at once, so an updated worker never waits behind an open window.
 * - activate: delete **every** cache this origin holds — a guard against an earlier worker, or a future
 *   edit, having left one — and claim open windows.
 * - no fetch handler. Every request goes straight to the network, so nothing here can break the range
 *   requests the screenshot viewer makes for `/media`.
 *
 * It is registered only by the production build (`client/main.tsx`), so Vite's dev server and the e2e
 * suite never get one.
 *
 * How to remove it — a registered worker is sticky
 * ------------------------------------------------
 * It stays registered after this file is deleted, until the browser is told otherwise:
 * - Chrome: open http://127.0.0.1:8787, DevTools (F12) → Application → Service workers → Unregister;
 *   or chrome://serviceworker-internals → find 127.0.0.1:8787 → Unregister.
 * - Or, in that page's console: navigator.serviceWorker.getRegistrations()
 *     .then((all) => Promise.all(all.map((r) => r.unregister())))
 * Uninstalling the app (its window's ⋮ menu → Uninstall) does not by itself unregister it.
 */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.caches
      .keys()
      .then((names) => Promise.all(names.map((name) => self.caches.delete(name))))
      .then(() => self.clients.claim()),
  )
})
