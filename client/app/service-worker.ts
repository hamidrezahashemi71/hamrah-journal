/**
 * Registers `/sw.js` — **only in the production build** (13c). The worker caches nothing; why, and how to
 * unregister it, is written in `client/public/sw.js` itself.
 *
 * Not in development, because a registered worker is sticky: one left on Vite's port would outlive the
 * session that made it, and the e2e suite, which runs against that port, would inherit it without saying so.
 * A refused registration changes nothing the app does, so it is reported and otherwise ignored.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.register('/sw.js').catch((cause: unknown) => {
    console.warn('service worker not registered', cause)
  })
}
