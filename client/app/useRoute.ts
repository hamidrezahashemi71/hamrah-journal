import { useSyncExternalStore } from 'react'

import { dateVeil, useDateVeil } from '../features/sim/dateVeil.ts'
import { canStepBack, stepsAfter } from './back.ts'
import { parseRoute, routeToHash, type DateVeil, type Route } from './routes.ts'

/**
 * The only impure part of routing: a subscription to `hashchange`.
 *
 * `useSyncExternalStore` is the platform's own primitive for exactly this — an external source
 * of truth that React needs to stay in step with — so there is no state to keep in sync by hand
 * and no effect that copies the URL into state.
 *
 * On the simulator's page a random day's date is veiled (SIM-3d, D-759): the route is read and written through the
 * veil, which is always null on his journal's page — so there, nothing here changed.
 *
 * And the tab's steps inside the app since it loaded (UX-10A item 5, `back.ts`), for the back icon — in memory, started
 * by the first subscriber (the app, at load).
 */
let steps: string[] | null = null
let replacing = false

const track = (): void => {
  steps = stepsAfter(steps ?? [], window.location.hash, replacing)
  replacing = false
}

function subscribe(onChange: () => void): () => void {
  if (steps === null) {
    steps = [window.location.hash]
    window.addEventListener('hashchange', track)
  }
  window.addEventListener('hashchange', onChange)
  return () => {
    window.removeEventListener('hashchange', onChange)
  }
}

const getSnapshot = (): string => window.location.hash

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getSnapshot)
  return parseRoute(hash, useDateVeil(), import.meta.env.DEV)
}

/**
 * **The date veil, as the router reads it** (SIM-3d, D-759) — for a core page that must say «روز بازی» or send the played
 * day (SEARCH-1 D6, D-1177) and may not import the simulator's module itself (C13): this file's own reader, its one edge.
 */
export function useVeil(): DateVeil {
  return useDateVeil()
}

/** Go somewhere. Assigning the hash is what fires `hashchange`, so the store updates itself. */
export function navigate(route: Route): void {
  window.location.hash = routeToHash(route, dateVeil())
}

/** Replace the current entry — used when resolving `#/` to a real destination on first load, so
 *  the empty URL does not become a back-button trap. */
export function navigateReplacing(route: Route): void {
  const hash = routeToHash(route, dateVeil())
  replacing = hash !== window.location.hash // the same address fires no `hashchange`, so it must not mark the next move
  window.location.replace(`${window.location.pathname}${window.location.search}${hash}`)
}

/** The back icon (UX-10A item 5): one step back if this tab moved inside the app, else `elsewhere` — the journal. */
export function goBack(elsewhere: () => void): void {
  if (steps !== null && canStepBack(steps)) window.history.back()
  else elsewhere()
}
