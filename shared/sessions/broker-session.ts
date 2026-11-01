import type { BreakoutSession } from '../schemas/breakout.ts'

/**
 * **The session a trade was taken in, by the broker's own wall clock** (GREEN-1, D-654) — the owner's four labels, and
 * the minutes left to New York's open. Pure: the minute of the broker's day is an argument.
 *
 * Not a second copy of `sessions.ts`. That one is each exchange's own hours in its own zone, overlapping, for the strip
 * beside the day (FIELD-3, D-634). This one is how he *names* the hour he traded in, on the clock his terminal shows —
 * four windows that never overlap, so a fill has one name. Both brokers keep their clock in step with New York's DST,
 * so these broker hours stay the same exchange moments all year. 00:00–03:00 is in no window, and gets no name.
 */
export const BROKER_SESSIONS = [
  { id: 'asia', fromMin: 3 * 60, toMin: 10 * 60 },
  { id: 'london', fromMin: 10 * 60, toMin: 16 * 60 + 30 },
  { id: 'overlap', fromMin: 16 * 60 + 30, toMin: 19 * 60 },
  { id: 'new_york', fromMin: 19 * 60, toMin: 24 * 60 },
] as const

export type BrokerSessionId = (typeof BROKER_SESSIONS)[number]['id']

/** New York's open on the broker's clock, 16:30 — and how near before it a fill is counted as "before the open". */
export const NY_OPEN_MIN = 16 * 60 + 30
export const NY_OPEN_WINDOW_MIN = 90

/** The window a minute of the broker's day falls in — each from its start, up to but not including its end. */
export function brokerSessionAt(minuteOfDay: number): BrokerSessionId | null {
  return BROKER_SESSIONS.find((session) => minuteOfDay >= session.fromMin && minuteOfDay < session.toMin)?.id ?? null
}

/** Minutes until New York opens, only when that is more than 0 and at most 90; otherwise null. */
export function minutesToNyOpen(minuteOfDay: number): number | null {
  const left = NY_OPEN_MIN - minuteOfDay
  return left > 0 && left <= NY_OPEN_WINDOW_MIN ? left : null
}

/** A session's first hour is its open, for BRK-1's six names. */
export const SESSION_OPEN_MIN = 60

/**
 * **BRK-1's session of a moment** (D-868): the four windows above, London's and New York's first hour split off as their
 * open — 10:00–11:00 `LONDON_OPEN`, 16:30–17:30 `NY_OPEN` (the overlap begins with New York's open, and its rest and
 * New York's own hours are `NY`) — and 00:00–03:00, in no window, `OTHER`. Never a second set of hours.
 */
export function breakoutSessionAt(minuteOfDay: number): BreakoutSession {
  const session = brokerSessionAt(minuteOfDay)
  const window = BROKER_SESSIONS.find((each) => each.id === session)
  const opening = window !== undefined && minuteOfDay < window.fromMin + SESSION_OPEN_MIN
  if (session === 'asia') return 'ASIA'
  if (session === 'london') return opening ? 'LONDON_OPEN' : 'LONDON'
  if (session === 'overlap') return opening ? 'NY_OPEN' : 'NY'
  return session === 'new_york' ? 'NY' : 'OTHER'
}
