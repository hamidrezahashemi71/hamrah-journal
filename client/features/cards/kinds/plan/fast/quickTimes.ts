import { brokerDayStart, brokerDayOfUnix, brokerNowUnix, DAY_SECONDS } from '../../../../../../shared/broker-day.ts'
import { brokerClockOf } from '../../../../../../shared/plan-cancel.ts'
import type { BrokerClockNow } from '../../../../../../shared/schemas/broker-clock-now.ts'

/**
 * **The quick expiry times of «پلن سریع»** (FAST-PLAN-1 slide 8, D-1230) — pure: half an hour, one, two and four hours from now on
 * the broker's clock, rounded up to the next five minutes, each the HH:MM his press writes into the box.
 *
 * - **None past the day's last sendable minute** — the broker's midnight less a quarter of an hour, the send's own ceiling
 *   (`dayEndOf`, which core may not import: a test holds the two equal). An HH:MM after midnight would be read as this morning's.
 * - **None without the broker's clock of today**: an offset measured on another day may be the other side of a clock change, so
 *   there are no tiles, and the box is there as always. The simulator's clock is the played one, at its own offset.
 */
const AFTER_MINUTES = [30, 60, 120, 240] as const
const STEP_SECONDS = 5 * 60
const LAST_QUARTER_SECONDS = 15 * 60

export interface QuickTime {
  readonly seconds: number
  /** HH:MM on the broker's clock. */
  readonly clock: string
}

export function quickTimes(brokerNow: number): readonly QuickTime[] {
  const end = brokerDayStart(brokerNow) + DAY_SECONDS - LAST_QUARTER_SECONDS
  return AFTER_MINUTES.map((minutes) => ({ seconds: minutes * 60, at: Math.ceil((brokerNow + minutes * 60) / STEP_SECONDS) * STEP_SECONDS }))
    .filter(({ at }) => at <= end)
    .map(({ seconds, at }) => ({ seconds, clock: brokerClockOf((at - brokerDayStart(at)) / 60) }))
}

/** The broker's now, from the clock the page has — the played one's offset, else the account's as measured today; null for neither. */
export function brokerNowOf(now: Date, clock: BrokerClockNow | null, played: { readonly on: boolean; readonly offset: number | null }): number | null {
  if (played.on) return played.offset === null ? null : brokerNowUnix(now, played.offset)
  if (clock?.state !== 'stored') return null
  const unix = brokerNowUnix(now, clock.offset_minutes)
  return brokerDayOfUnix(unix) === clock.measured_day ? unix : null
}
