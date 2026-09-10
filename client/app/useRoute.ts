import { useSyncExternalStore } from 'react'

import { parseRoute, routeToHash, type Route } from './routes.ts'

/**
 * The only impure part of routing: a subscription to `hashchange`.
 *
 * `useSyncExternalStore` is the platform's own primitive for exactly this — an external source
 * of truth that React needs to stay in step with — so there is no state to keep in sync by hand
 * and no effect that copies the URL into state.
 */

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  return () => {
    window.removeEventListener('hashchange', onChange)
  }
}

const getSnapshot = (): string => window.location.hash

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getSnapshot)
  return parseRoute(hash)
}

/** Go somewhere. Assigning the hash is what fires `hashchange`, so the store updates itself. */
export function navigate(route: Route): void {
  window.location.hash = routeToHash(route)
}

/** Replace the current entry — used when resolving `#/` to a real destination on first load, so
 *  the empty URL does not become a back-button trap. */
export function navigateReplacing(route: Route): void {
  window.location.replace(`${window.location.pathname}${window.location.search}${routeToHash(route)}`)
}
