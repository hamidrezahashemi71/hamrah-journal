import { DAY_SECONDS } from '../broker-day.ts'
import { hasFired, positionSubject } from './facts.ts'
import { positionsOpenedToday } from './positions-today.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R6 — his last trade of the day, and every one past it** (Q2) and **R7 — a position opened outside his allowed
 * hours** (level 1). Both are **off until he sets them**. R7 reads the broker day's opening deals; R6 its positions.
 */

/**
 * R6 (owner's ruling 2026-10-21, D-662 — it fired at N+1 and counted legs before): **level 2 at the Nth position**,
 * the one that ends his day, and **level 3 for each one after it**. A pyramid is one trade (`positionsOpenedToday`).
 * `step` is the count, so each firing is once.
 */
export const r6MaxTrades: GuardRule = {
  id: 'R6',
  judge({ facts, figures, fired }) {
    const max = facts.settings.max_trades_per_day
    if (max === null) return []
    if (figures === null) return 'unavailable'
    const trades = positionsOpenedToday(facts, figures)
    if (trades < max || hasFired(fired, 'R6', '', trades)) return []
    return [{ rule: 'R6', level: trades === max ? 2 : 3, subject: '', step: trades, measured: { trades, max_trades_per_day: max } }]
  },
}

/** The minute of HIS day a broker time falls on: the broker's clock back to UTC, then on to his. */
export function localMinuteOf(brokerTimeUnix: number, brokerOffsetMinutes: number, localOffsetMinutes: number): number {
  const local = brokerTimeUnix + (localOffsetMinutes - brokerOffsetMinutes) * 60
  return Math.floor((((local % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS) / 60)
}

/** Inside `[from, to)`; `from > to` is a window across midnight. */
export function withinHours(minute: number, from: number, to: number): boolean {
  return from < to ? minute >= from && minute < to : minute >= from || minute < to
}

export const r7AllowedHours: GuardRule = {
  id: 'R7',
  judge({ facts, figures, fired }) {
    const { allowed_from_minute: from, allowed_to_minute: to } = facts.settings
    if (from === null || to === null) return []
    if (figures === null) return 'unavailable'

    return figures.openings.flatMap((opening) => {
      const subject = positionSubject(opening.position_id)
      const local_minute = localMinuteOf(opening.broker_time_unix, facts.brokerOffsetMinutes, facts.localOffsetMinutes)
      if (withinHours(local_minute, from, to) || hasFired(fired, 'R7', subject, 0)) return []
      return [{
        rule: 'R7' as const, level: 1 as const, subject, step: 0,
        measured: { symbol: opening.symbol, local_minute, allowed_from_minute: from, allowed_to_minute: to },
      }]
    })
  },
}
