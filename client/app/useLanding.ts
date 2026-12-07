import { useEffect, useEffectEvent, useRef } from 'react'

import type { Route } from './routes.ts'
import { navigateReplacing } from './useRoute.ts'

/** An address's one-shot target and the same address without it. */
export interface Landing {
  readonly target: string
  readonly drop: Route
}

/**
 * **An address's one-shot target** (SEARCH-1 commit 4, D-1178) — `card=` on a day, `lesson=` on «درس‌ها»: what a search's
 * row lands on. Acted on once, when the page holding it is drawn, then dropped from the address — replaced, so Back and a
 * reload do not act again. The one way in for every later "open the journal on this card": never a second mechanism.
 */
export function useLanding(landing: Landing | null, land: (target: string) => void): void {
  const landed = useRef<string | null>(null)
  const target = landing?.target ?? null
  const act = useEffectEvent((next: string | null) => {
    if (next === null || landing === null) {
      landed.current = null
      return
    }
    if (landed.current === next) return // a second run before the address has moved (StrictMode's)
    landed.current = next
    land(next)
    navigateReplacing(landing.drop)
  })
  useEffect(() => { act(target) }, [target])
}

/**
 * **A day address's card, to go to once** (D-1178): the card it names when the day drawn is the day it names — never on
 * a day still drawn while the next one is read — and the same address without it. Null on any other route.
 */
export function dayLandingOf(route: Route, day: string): Landing | null {
  if (route.name !== 'month' || route.card === undefined || route.day !== day) return null
  return { target: route.card, drop: { name: 'month', accountId: route.accountId, month: route.month, day: route.day } }
}
