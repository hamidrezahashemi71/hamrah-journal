import { useEffect, useRef } from 'react'

import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'

/**
 * **What the server changed by itself appears without a reload** (5L-B; widened by UX-7 item 4, D-845). The day view
 * reads the guard's status every five seconds already (`useAlerts`); when what that status says of the account moves,
 * the day view is read again — the write bus's one announce (`dayChanged.ts`), exactly as after a save of his.
 *
 * What moves it: the guard writing a card or storing a stop or target move (5L-B, FIELD-1G, D-623), and its state —
 * the broker's clock measured at last («ساعت بروکر سنجیده نشده» gone: the context, the mood and the news are read
 * again), the terminal bound or lost — the day it watches, and its news calendar coming fresh or going stale; and SIG-A's
 * shadow pass keeping a signal or the 09:30 proposal (`signals_at`, D-856), so the shadow list and the context's
 * proposal line appear as they are found (S4); and its condition engine keeping a plan's rule that fired (`conditions_at`,
 * D-860), so the plan's line appears on its card; and BRK-1's pass filling a card's breakout snapshot (`breakouts_at`,
 * D-872), so its line appears as soon as it is filled — a minute or two after the save. No second channel and no second timer: the read that was already
 * repeating.
 */

/** One key of what the status says of this account; any change of it is something the day view reads differently. */
export function guardChangeOf(guard: GuardStatus, accountId: string): string {
  if (guard.state !== 'watching') return guard.state
  if (guard.account_id !== accountId) return 'watching another account'
  // `writes` beside the two instants (D-1176): under the simulator they are PLAYED instants, and a second write while the
  // replay stands still — a manual Buy after the replay's own #result — left them, and its card, where they were.
  return ['watching', guard.broker_day, guard.recorded_at ?? '', guard.moves_at ?? '', String(guard.writes ?? ''), guard.calendar, guard.signals_at ?? '', guard.conditions_at ?? '', guard.breakouts_at ?? ''].join('|')
}

/**
 * Whether the page should re-read: the key is not the one last seen. `seen` is `undefined` before the first answer,
 * which never asks for a re-read — the page has only just read everything.
 */
export function hasChangedSince(seen: string | undefined, now: string): boolean {
  return seen !== undefined && now !== seen
}

/** Announces a change each time the key moves. `guard` is null until the first answer, and on a past day's record. */
export function useGuardChanges(guard: GuardStatus | null, accountId: string): void {
  const seen = useRef<string | undefined>(undefined)
  const key = guard === null ? undefined : guardChangeOf(guard, accountId)
  useEffect(() => {
    if (key === undefined) return
    const moved = hasChangedSince(seen.current, key)
    seen.current = key
    if (moved) announceDayChanged()
  }, [key])
}
