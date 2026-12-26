import { brokerDayStart, DAY_SECONDS } from '../broker-day.ts'
import type { ClosedTrade } from './day-stop.ts'

/**
 * **The weekly kill: one symbol's R since Monday, 00:00 broker** (SIZE-CEIL-1, D-1252) — the chat's protocol sections 1 and 9.
 * Pure. R is the journal's own, the hundredths each trade's card shows, so the week is the sum of what he can read.
 */

/** The broker's Monday midnight at or before a broker time. 1970-01-01 was a Thursday: day 4 is the first Monday. */
export function brokerWeekStart(brokerTimeUnix: number): number {
  const day = Math.floor(brokerDayStart(brokerTimeUnix) / DAY_SECONDS)
  return (day - ((((day - 4) % 7) + 7) % 7)) * DAY_SECONDS
}

/** Null when no trade of the symbol that has an R closed this week: nothing is said as a zero. */
export function weekRHundredths(closedThisWeek: readonly ClosedTrade[], symbol: string): number | null {
  const rs = closedThisWeek.flatMap((trade) => (trade.symbol === symbol && trade.r_hundredths !== null ? [trade.r_hundredths] : []))
  return rs.length === 0 ? null : rs.reduce((sum, r) => sum + r, 0)
}

/** At or below minus the setting. A null setting is off. */
export function weekKilled(week_r_hundredths: number | null, kill_r_hundredths: number | null): boolean {
  return week_r_hundredths !== null && kill_r_hundredths !== null && week_r_hundredths <= -kill_r_hundredths
}
