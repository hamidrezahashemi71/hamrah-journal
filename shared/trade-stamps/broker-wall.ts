import { brokerDayOfUnix } from '../broker-day.ts'
import { offsetFor, type Measurement } from '../clock-history.ts'
import type { Card } from '../schemas/card.ts'
import type { DayMood } from '../schemas/day-mood.ts'

/**
 * **Where a card stands on the broker's clock** (GREEN-1, D-655): the instant it happened, and — when the broker's clock
 * can be known — the broker's day and minute of day. Pure.
 *
 * The broker stamp a sync wrote (`mt5_broker_time`) is the broker's clock itself. A card without one is placed by the
 * account's stored offsets, chosen by date (`offsetFor`, D-348). With neither there is no broker clock, and nothing
 * here guesses one: the day and the minute are null.
 */
export interface BrokerWall {
  readonly instantMs: number
  readonly brokerDay: string | null
  readonly minuteOfDay: number | null
}

const SECOND_MS = 1000
const MINUTE_S = 60

/** A broker stamp (`2026-10-20T15:21:40`, no offset) as broker seconds — the wall clock read as if it were UTC. */
const brokerUnixOf = (stamp: string): number => Date.parse(`${stamp}Z`) / SECOND_MS

/**
 * **A card's moment as broker seconds** — its broker stamp when a sync wrote one, else its instant placed by the offset of
 * its own broker date; null with no offset at all. Also BRK-1's moment (D-872).
 */
export function brokerSecondsOf(card: Pick<Card, 'occurred_at' | 'mt5_broker_time'>, offsets: readonly Measurement[]): number | null {
  if (card.mt5_broker_time !== null) return brokerUnixOf(card.mt5_broker_time)
  const [first, ...rest] = offsets
  if (first === undefined) return null
  const instant = Math.floor(Date.parse(card.occurred_at) / SECOND_MS)
  // The offset is chosen by the broker's date; the latest offset places the instant near enough to name that date.
  const near = instant + (offsets.at(-1)?.offset_minutes ?? first.offset_minutes) * MINUTE_S
  return instant + offsetFor(near, [first, ...rest]).offset_minutes * MINUTE_S
}

export function brokerWall(card: Pick<Card, 'occurred_at' | 'mt5_broker_time'>, offsets: readonly Measurement[]): BrokerWall {
  const instantMs = Date.parse(card.occurred_at)
  const unix = brokerSecondsOf(card, offsets)
  if (unix === null) return { instantMs, brokerDay: null, minuteOfDay: null }
  // Whole minutes of the wall clock: 15:21:40 is minute 921, as his terminal's clock reads it.
  const minuteOfDay = Math.floor((((unix % 86_400) + 86_400) % 86_400) / MINUTE_S)
  return { instantMs, brokerDay: brokerDayOfUnix(unix), minuteOfDay }
}

/**
 * Minutes from one instant to a later one, **to the nearest minute** (D-655): a plan at 21:17:47 and a fill at 21:21:32
 * (3 m 45 s) are 4; a loss at 15:23:42 and a fill at 15:29:02 (5 m 20 s) are 5 — the owner's own reading of both days.
 * Floored, the first is 3; rounded up, or cut to each card's minute, the second is 6. A half minute rounds up. Null when
 * the second is earlier (never negative).
 */
export function minutesBetween(fromMs: number, toMs: number): number | null {
  return toMs >= fromMs ? Math.round((toMs - fromMs) / (MINUTE_S * SECOND_MS)) : null
}

export type MoodRow = Pick<DayMood, 'account_id' | 'broker_day' | 'at' | 'mood'>

/**
 * **His mood when he entered**: the latest mood of the account and day set at or before the instant — never one set
 * after, as `contextAt` judges a fill by the call in force. Rows in the order set; two at one instant resolve to the
 * later-written. `day` is the journal's tab, which is what `day_moods.broker_day` holds (0038: "the tab of the same
 * date"); `data-integrity-reviewer` found the first draft matching the fill's true broker day, which differs from his
 * 00:00 to 00:30.
 */
export function moodAt(rows: readonly MoodRow[], accountId: string, day: string, atMs: number): MoodRow | null {
  let found: MoodRow | null = null
  let foundMs = Number.NEGATIVE_INFINITY
  for (const row of rows) {
    const ms = Date.parse(row.at)
    if (row.account_id === accountId && row.broker_day === day && ms <= atMs && ms >= foundMs) {
      found = row
      foundMs = ms
    }
  }
  return found
}
