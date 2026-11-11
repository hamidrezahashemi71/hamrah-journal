import { brokerStampIso } from '../broker-clock.ts'
import { isMarketClosedDay } from '../market-closed.ts'
import type { DayWatchRow } from '../schemas/day-watch.ts'
import { DETECT_MINUTES } from '../sp2l/detect-window.ts'

/**
 * **Was the journal watching this day? — the verdict, from the day's `day_watch` row** (WATCH-1, D-955). Pure.
 *
 * - **FULL «کامل»** — the 09:30 proposal exists AND the detector read MetaTrader in every one of its 282 minutes
 *   10:32–15:13 (the owner's R2, strict: one dropped read is a minute not watched live, though catch-up keeps the
 *   signals).
 * - **PARTIAL «ناقص»** — the pass looked at least once in 09:30–15:13, and the day is not FULL.
 * - **NONE «نبود»** — the pass never looked in the window: no row, or a row a clock reading alone made.
 *
 * And when nothing is judged at all (R6): **OPEN** on Saturday and Sunday (D-631's one rule), and on any day before the
 * account's first watched day — the days before WATCH-1 existed were not recorded, so they are not «نبود» — and on a
 * day not over yet with no read: no «نبود» at 08:00 on a morning he will start the journal before 09:30, on the screen
 * or in day.md, which the daytime chat's context pack carries (`data-integrity-reviewer`, D-956). **null** for an
 * account the pass has never watched (a simulator twin, an account MetaTrader is never on). "Today" arrives as an
 * argument — his local day, the one the screen's tabs name (`localDay`).
 */
export type WatchVerdict = 'FULL' | 'PARTIAL' | 'NONE'

export interface WatchFacts {
  readonly state: WatchVerdict
  /** The first and last minute the pass looked, `HH:MM` on the broker's clock — null exactly on NONE. */
  readonly from: string | null
  readonly to: string | null
  readonly detector_minutes: number
  /** The minutes a whole day has: 282. */
  readonly detector_of: number
  /** The 09:30 proposal is stored for this day — read from `context_proposals`, never copied (R4). */
  readonly proposal: boolean
  readonly clock_reads: number
}

export type DayWatchView = { readonly state: 'OPEN' } | WatchFacts

/**
 * **A journal tab's day is the broker day of that name** (D-631, the owner's Q1) — said here once, so the one place the
 * screen's day becomes the row's key is named. It holds for the window that matters: 09:30–15:13 broker is 11:00–16:43
 * Tehran at +02:00 and 10:00–15:43 at +03:00, the same calendar date (`view.test.ts`).
 */
export const brokerDayOfTab = (day: string): string => day

export function watchVerdictOf(row: DayWatchRow | null, proposal: boolean): WatchVerdict {
  if (row === null || row.first_read_time === null) return 'NONE'
  return proposal && row.detector_minutes >= DETECT_MINUTES ? 'FULL' : 'PARTIAL'
}

const brokerClock = (time: number | null): string | null => (time === null ? null : brokerStampIso(time).slice(11, 16))

export interface DayWatchInput {
  readonly day: string
  readonly row: DayWatchRow | null
  readonly proposal: boolean
  /** The account's first broker day with a read by the pass — null when it has none. */
  readonly firstDay: string | null
  /** His local day now: a day on or after it is not over, and a missing read there says nothing yet. */
  readonly today: string
}

export function dayWatchView({ day, row, proposal, firstDay, today }: DayWatchInput): DayWatchView | null {
  if (firstDay === null) return null
  if (isMarketClosedDay(day) || day < firstDay) return { state: 'OPEN' }
  const state = watchVerdictOf(row, proposal)
  if (state === 'NONE' && day >= today) return { state: 'OPEN' }
  const read = state === 'NONE' ? null : row
  return {
    state,
    from: brokerClock(read?.first_read_time ?? null),
    to: brokerClock(read?.last_read_time ?? null),
    detector_minutes: row?.detector_minutes ?? 0,
    detector_of: DETECT_MINUTES,
    proposal,
    clock_reads: row?.clock_reads ?? 0,
  }
}

/** **SIG-C's exit criterion counts only these** (WATCH-1): the days, in order, whose verdict is FULL. */
export function fullyWatchedDays(days: readonly { readonly day: string; readonly view: DayWatchView | null }[]): string[] {
  return days.filter(({ view }) => view?.state === 'FULL').map(({ day }) => day).sort()
}
