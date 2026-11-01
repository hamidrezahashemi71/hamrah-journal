import { brokerDayOfUnix, brokerDayStart, DAY_SECONDS } from '../broker-day.ts'
import { M1_SECONDS } from '../sp2l/bars.ts'
import { SIGNAL1_PYRAMID, type Signal1Pyramid } from './params.ts'

/**
 * **Which week, which days, and when** (SIG-C item 1; the owner's plan-mode rulings R1 and R4 of 2026-11-02). Pure — the
 * clock is a parameter (rule 8).
 *
 * - **The week** begins at broker Saturday 00:00. Its run reads the market of the days before that Saturday only, so a
 *   catch-up on Monday morning computes the very window Saturday would have: the same row, never a second one (R4: every
 *   bar it reads is of a day that is over).
 * - **When**: the broker Saturday from 01:00 and all of Sunday; Monday to Friday only before 09:30, a missed weekend's
 *   catch-up — never during his session. The hour into Saturday is R4's margin: Friday's last bar is final by then,
 *   whatever the host clock's residual against the broker's (D-859).
 * - **The window**: the 60 newest broker days that have bars before that Saturday. **A 61st must exist** — proof that
 *   MetaTrader's history reaches back past the window, so its first day is whole; a shorter history is no row at all,
 *   never a shorter window (the brief: missing history → absent, never guessed).
 */

const SATURDAY = 6

/** Broker Saturday 00:00 at or before `brokerNow`: the start of the run's week. */
export function weekStartOf(brokerNow: number): number {
  const dayStart = brokerDayStart(brokerNow)
  const weekday = new Date(dayStart * 1000).getUTCDay()
  return dayStart - ((weekday - SATURDAY + 7) % 7) * DAY_SECONDS
}

/** Whether the week's run may happen at this broker minute. */
export function edgeRunDue(brokerNow: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): boolean {
  const dayStart = brokerDayStart(brokerNow)
  const weekday = new Date(dayStart * 1000).getUTCDay()
  if (weekday === SATURDAY) return brokerNow >= dayStart + rules.saturdayFromMinute * M1_SECONDS
  if (weekday === 0) return true
  return brokerNow < dayStart + rules.catchUpBeforeMinute * M1_SECONDS
}

export interface EdgeWindow {
  readonly from: string
  readonly to: string
  readonly days: readonly string[]
}

/** The window over `daysWithBars` (broker days, ascending, distinct) for the week starting at `weekStart`. */
export function edgeWindow(daysWithBars: readonly string[], weekStart: number, rules: Signal1Pyramid = SIGNAL1_PYRAMID): EdgeWindow | null {
  const saturday = brokerDayOfUnix(weekStart)
  const before = daysWithBars.filter((day) => day < saturday)
  if (before.length < rules.windowDays + 1) return null
  const days = before.slice(-rules.windowDays)
  return { from: days[0] as string, to: days.at(-1) as string, days }
}

/** The week's row is already written when one ends in the seven days before its Saturday. */
export function weekRowEnds(weekStart: number): { readonly from: string; readonly to: string } {
  return { from: brokerDayOfUnix(weekStart - 7 * DAY_SECONDS), to: brokerDayOfUnix(weekStart - DAY_SECONDS) }
}
