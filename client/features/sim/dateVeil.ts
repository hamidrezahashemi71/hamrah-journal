import { useSyncExternalStore } from 'react'

import type { SimClock } from '../../../shared/sim/clock.ts'
import { localDay } from '../../../shared/time.ts'
import type { DateVeil } from '../../app/routes.ts'
import { isSim, simClock, subscribeSimClock } from './simClock.ts'

/**
 * **A random day's date, veiled in the framed journal itself** (SIM-3d, owner's ruling 2026-10-27, D-759): while the
 * simulator plays a day with its dates hidden, the address carries a token and no date (`routes.ts`), the day tabs show
 * «روز بازی» and its weekday, and the month's name, arrows and «امروز» are gone. Revealed only in the session result,
 * after «پایان روز».
 *
 * - **His journal never veils**: not the simulator's page, no veil — whatever any clock says.
 * - **Before the SIM page's clock has loaded, it is veiled**, with its day not yet known: a reload of a hidden day must
 *   never flash the date while the clock is on its way (scope-warden, SIM-3d). A day played openly unveils a moment later.
 * - **The veiled day is the journal's own day** — `localDay()`, which on the simulator's page is the played instant's
 *   (D-735) — so it is the day its cards are filed under and the tab it selects.
 */
export function veilOf(sim: boolean, clock: SimClock | null, today: () => string): DateVeil {
  if (!sim) return null
  if (clock === null) return { day: null }
  return clock.anchor.hide_dates ? { day: today() } : null
}

/** `getUTCDay()`'s order, Sunday first — the keys of the simulator's `weekdays` words. */
export const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const
export type Weekday = (typeof WEEKDAYS)[number]

/** A day's weekday, read from the date itself — the one thing of it the veiled tab says. */
export const weekdayOf = (day: string): Weekday => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()] ?? 'sunday'

/** The veil now, for the router's writes (`navigate`), which are not a render. */
export const dateVeil = (): DateVeil => veilOf(isSim(), simClock(), localDay)

/** The veil as one string, so a reader is woken when the veil changes — not by every clock the page reads. */
const veilKey = (veil: DateVeil): string => (veil === null ? '' : (veil.day ?? '?'))

/**
 * The veil, for a render. **Keyed, never the clock itself**: the router reads it, and a router woken by each one-second
 * clock re-rendered the whole simulator page every second — which reset a sent plan's line to its stale «ارسال شد»
 * (seen red in `sim.spec.ts`, SIM-3d).
 */
export function useDateVeil(): DateVeil {
  const key = useSyncExternalStore(subscribeSimClock, () => veilKey(dateVeil()))
  return key === '' ? null : { day: key === '?' ? null : key }
}
