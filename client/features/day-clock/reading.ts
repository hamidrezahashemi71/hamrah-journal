import { brokerDayOfUnix, brokerNowUnix } from '../../../shared/broker-day.ts'
import type { BrokerClockNow } from '../../../shared/schemas/broker-clock-now.ts'

/**
 * **What the day's clock shows — one pure rule** (CLOCK-1 C2, D-1167; the plan's §2.5). The instant, his zone's offset and
 * the simulator's are arguments, so every case below is a unit test that runs in any zone.
 *
 * - **A played clock** (the simulator's page — decided by the page's own slot, never by the read): the played instant T,
 *   to the minute — T moves in whole minutes there, so a second hand would stand and jump; with no played offset known,
 *   nothing (never the stored path).
 * - **This account's answer in hand:** `stored` → the broker's wall clock at the stored offset (`brokerNowUnix`, the
 *   server's own formula), marked with its broker day whenever that is not today's broker day by the same offset (the
 *   data-integrity-reviewer's MAJOR: a stored offset is never shown as "now" with no sign); `unmeasured` or `no-login` →
 *   his own clock, labelled so. It stands over a later failed re-read.
 * - **No answer of this account, and the read failed, or its clock did not parse** → his own clock, labelled.
 * - **Nothing in hand yet, or another account's answer** (`useResource` keeps the last answer across an account switch) →
 *   nothing: no local flash before the broker's time.
 */

/** A wall clock's reading. `s` null: drawn without seconds (a played clock). */
export interface Wall {
  readonly h: number
  readonly m: number
  readonly s: number | null
}

/** What the page holds of the clock-notice read: the clock of the answer in hand (undefined: none; null: it did not parse), and whether its last read failed. */
export interface ClockInHand {
  readonly clock: BrokerClockNow | null | undefined
  readonly failed: boolean
}

/** The instant, and his zone's offset from UTC at it (`-new Date(now).getTimezoneOffset()`). */
export interface Moment {
  readonly nowMs: number
  readonly localOffsetMinutes: number
}

/** Null: his journal's clock, the real one. Else the simulator's played clock, with its broker offset (null: not known yet). */
export type PlayedClock = { readonly offsetMinutes: number | null } | null

export type Reading =
  | { readonly shows: 'nothing' }
  /** The broker's wall clock at a stored offset; `staleDay` the measurement's broker day when it is not today's, else null. */
  | { readonly shows: 'broker'; readonly wall: Wall; readonly local: Wall; readonly broker: string; readonly offsetMinutes: number; readonly measuredDay: string; readonly staleDay: string | null }
  /** His own clock: no broker clock can be read here. */
  | { readonly shows: 'local'; readonly wall: Wall }
  /** The simulator's played instant, to the minute; `local` the same instant on his clock. */
  | { readonly shows: 'played'; readonly wall: Wall; readonly local: Wall; readonly offsetMinutes: number }

/** A wall clock `offsetMinutes` from UTC at `nowMs`, read with UTC getters so the browser's zone never enters it. */
export function wallAt(nowMs: number, offsetMinutes: number, seconds: boolean): Wall {
  const at = new Date(nowMs + offsetMinutes * 60_000)
  return { h: at.getUTCHours(), m: at.getUTCMinutes(), s: seconds ? at.getUTCSeconds() : null }
}

export function readingOf(accountId: string, inHand: ClockInHand, { nowMs, localOffsetMinutes }: Moment, played: PlayedClock): Reading {
  if (played !== null) {
    if (played.offsetMinutes === null) return { shows: 'nothing' }
    return { shows: 'played', wall: wallAt(nowMs, played.offsetMinutes, false), local: wallAt(nowMs, localOffsetMinutes, false), offsetMinutes: played.offsetMinutes }
  }
  const { clock, failed } = inHand
  if (clock !== undefined && clock !== null && clock.account_id === accountId) {
    if (clock.state !== 'stored') return { shows: 'local', wall: wallAt(nowMs, localOffsetMinutes, true) }
    const brokerNow = brokerNowUnix(new Date(nowMs), clock.offset_minutes)
    const today = brokerDayOfUnix(brokerNow)
    return {
      shows: 'broker',
      wall: wallAt(brokerNow * 1000, 0, true),
      local: wallAt(nowMs, localOffsetMinutes, true),
      broker: clock.broker,
      offsetMinutes: clock.offset_minutes,
      measuredDay: clock.measured_day,
      staleDay: clock.measured_day === today ? null : clock.measured_day,
    }
  }
  if (failed || clock === null) return { shows: 'local', wall: wallAt(nowMs, localOffsetMinutes, true) }
  return { shows: 'nothing' }
}

/** The three hands' angles, clockwise from 12. The hour hand moves with the minutes; the minute hand steps once a minute. */
export function handsOf({ h, m, s }: Wall): { readonly hour: number; readonly minute: number; readonly second: number | null } {
  return { hour: (h % 12) * 30 + m * 0.5, minute: m * 6, second: s === null ? null : s * 6 }
}

/** `HH:MM`, Latin digits — the clock's time to the minute (its accessible name, the converter's placeholder). */
export function hhmm({ h, m }: Wall): string {
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** `HH:MM:SS`, or `HH:MM` for a wall drawn without seconds. */
export function clockText(wall: Wall): string {
  return wall.s === null ? hhmm(wall) : `${hhmm(wall)}:${String(wall.s).padStart(2, '0')}`
}
