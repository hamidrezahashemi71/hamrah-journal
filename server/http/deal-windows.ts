import { brokerMidnight, DAY_SECONDS } from '../../shared/broker-day.ts'

/**
 * **Which stretch of MetaTrader's history a read asks for** — the day sync's, "sync what's missing"'s and the live
 * guard's. They lived beside the fill panel's deals route until that route went (SYNC-1, D-442), and are here unchanged.
 *
 * **A window is generous and never depends on the clock**: a deal's membership of a read is decided by whole seconds
 * either side of the day, and which day it belongs to is decided afterwards, by the measured offset (D-282, D-321).
 */

/**
 * **His day, plus a day either side, in whole seconds on the broker's clock — built from `Date.UTC`, deliberately**
 * (`brokerMidnight`, `shared/broker-day.ts`: the broker's day has one definition since 5L-A, D-389).
 *
 * The bounds are not instants and must not be computed as though they were: they are the broker's own
 * clock, which is encoded as if it were UTC. Going through local time here would shift the window by
 * this machine's offset — harmless today, because the window is a day wider than it needs to be in both
 * directions, and still the wrong arithmetic to leave in a file about broker clocks.
 */
export function dealWindowFor(day: string): { from: number; to: number } {
  const midnight = brokerMidnight(day)
  return { from: midnight - DAY_SECONDS, to: midnight + 2 * DAY_SECONDS }
}

/**
 * **Every day since the account opened** (day 23B-2, "sync what's missing" and the reconciliation's causes): from the
 * broker midnight a day before `opened_on` — the same day's margin as `dealWindowFor` — to two days past now. Now is
 * read on the host's clock and the bound is the broker's, so the end is two days wide: the broker's clock is hours
 * ahead of UTC, never days, and a deal stamped in the future is not one this window must exclude.
 */
export function historyWindowFor(openedOn: string, now: Date): { from: number; to: number } {
  return { from: brokerMidnight(openedOn) - DAY_SECONDS, to: Math.floor(now.getTime() / 1000) + 2 * DAY_SECONDS }
}

/**
 * **Whether a read from `window.from` holds the day the account opened** (23B-4; the exact-sum rule, `openingDeposits`).
 * "Sync what's missing" always does. A day sync does on the opening day's tab and the next one — the window starts a
 * broker day before the tab — and on no later tab, where "before the first trade" could only mean the first trade of
 * three days. The next tab misses only the stretch of his first local day before the broker's midnight (half an hour at
 * +03:00); an opening deposit made in it would make the sum fail, which offers the rows unticked — never covers one.
 */
export function readsTheOpening(window: { readonly from: number }, openedOn: string): boolean {
  return window.from <= brokerMidnight(openedOn)
}
