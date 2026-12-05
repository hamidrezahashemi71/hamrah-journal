import { useEffect } from 'react'

import { useResource, type Resource } from '../../app/useResource.ts'
import { guardMayRead } from '../plan-pin/panelOpen.ts'
import { readAlerts, RULES_CHANGED, type AlertsAnswer } from './api.ts'

/** How often today's alerts are re-read. The server's guard looks at MetaTrader on the same beat. */
export const REFRESH_MS = 5000

/** What a read is asked for: one account's one day. */
export const askedOf = (accountId: string, day: string): string => `${accountId}|${day}`

/** The events a page wakes by — the last read's memory forgets on the same ones (`mt-read/useFreshness.ts`). */
const WAKES: readonly { readonly target: 'document' | 'window'; readonly type: string }[] = [
  { target: 'document', type: 'visibilitychange' },
  { target: 'document', type: 'resume' },
  { target: 'window', type: 'pageshow' },
]

/**
 * **A day's alerts, re-read every five seconds while they can still change** (5L-A, D-386).
 *
 * The first read in the client that repeats on its own, and a narrow one:
 * - **only today's view** — a past day's alerts are a record, read once;
 * - **only while the tab is visible** — a hidden journal asks nothing, unless its plans panel is open (PIN-1, his Q1:
 *   the panel sits over MetaTrader exactly while the journal is covered, and must not keep a filled plan);
 * - **never when this process runs no guard** (`off`): nothing will ever arrive, so nothing is asked again.
 *
 * And at once when the page wakes (GUARD-READ-1 G2, D-1148; BATCH 5's inherited point 1, 7a): a tab shown again, a page
 * back from the cache, a frozen page resumed — so the last read's rust lasts until the journal answers, not a whole beat.
 *
 * It reads the journal's own rows. No request here reaches MetaTrader.
 *
 * **Each answer remembers what it was asked for** (D-1161): `useResource` keeps the answer in hand while the next read is on
 * its way, so for one round trip after the day or the account changes, the answer in hand is the tab before's. `own` says
 * whether it is this account's and this day's — today's status is read only from today's own read (`todaysStatus`).
 */
export function useAlerts(accountId: string, day: string | null, live: boolean): { readonly alerts: Resource<AlertsAnswer | null>; readonly own: boolean } {
  // With no day selected there are no alerts to show, and nothing is asked (FIELD-1B lifted this into `dayGuard.tsx`).
  // And on every write the bus announces (UX-7 item 4, D-845): an instrument confirmed, a setting saved, a card written.
  const read = useResource((signal) => (day === null ? Promise.resolve(null) : readAlerts(accountId, day, signal).then((answer) => ({ asked: askedOf(accountId, day), answer }))), [accountId, day], { refetch: 'on-day-change' })
  const alerts: Resource<AlertsAnswer | null> = { ...read, data: read.data?.answer ?? null }
  const { reload } = alerts
  const guardRuns = alerts.data !== null && alerts.data.guard.state !== 'off'

  useEffect(() => {
    if (!live || !guardRuns) return
    const timer = window.setInterval(() => {
      if (guardMayRead(document.visibilityState)) reload()
    }, REFRESH_MS)
    return () => {
      window.clearInterval(timer)
    }
  }, [live, guardRuns, reload])

  useEffect(() => {
    if (!live || !guardRuns) return
    const woke = (): void => {
      if (document.visibilityState === 'visible') reload()
    }
    for (const wake of WAKES) (wake.target === 'document' ? document : window).addEventListener(wake.type, woke)
    return () => {
      for (const wake of WAKES) (wake.target === 'document' ? document : window).removeEventListener(wake.type, woke)
    }
  }, [live, guardRuns, reload])

  // A saved rule is read again at once, past day or today, guard or none: «سازگاری قوانین» is Settings, not MetaTrader.
  useEffect(() => {
    window.addEventListener(RULES_CHANGED, reload)
    return () => {
      window.removeEventListener(RULES_CHANGED, reload)
    }
  }, [reload])

  return { alerts, own: isOwnRead(read.data, accountId, day) }
}

/** The answer in hand was asked for this account and this day — never the tab before's, and never when there is none. */
export function isOwnRead(read: { readonly asked: string } | null, accountId: string, day: string | null): boolean {
  return read !== null && day !== null && read.asked === askedOf(accountId, day)
}
