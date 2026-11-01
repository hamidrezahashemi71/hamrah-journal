import type { BreakoutApproach } from '../schemas/breakout.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { hasBodyToward, isOutsizedBar } from '../sp2l/detect.ts'
import { BREAKOUT_RULES, type BreakoutRules } from './rules.ts'

/**
 * **How price came to the level** (BRK-1, the owner's plan-mode ruling 1 of 2026-11-01, D-868). Pure.
 *
 * - **SPIKE**: the signal bar passes SP2L's own two signal-bar tests in the card's direction — a range ≥ 1.5 × the mean
 *   range of the 10 rows before it, a body ≥ 60 % of its range closing toward. They are `detectSp2l`'s own functions,
 *   imported, never a copy (`approach.test.ts` holds them the same on the October file).
 * - **CHANNEL**: not a spike, but the last 6 rows moved net in the card's direction (the last close beyond the first open).
 * - **NONE**: neither — it came at the level against the card, or not at all.
 *
 * Null when the rows are too few to judge the spike: fewer than 11 (SP2L's 10 before the bar).
 */
export function approachOf(rows: readonly OhlcBar[], direction: Direction, rules: BreakoutRules = BREAKOUT_RULES): BreakoutApproach | null {
  const last = rows.length - 1
  const signal = rows[last]
  const outsized = isOutsizedBar(rows, last)
  if (signal === undefined || outsized === null || rows.length < rules.recentBars) return null
  if (outsized && hasBodyToward(signal, direction)) return 'SPIKE'
  const first = rows[rows.length - rules.recentBars] as OhlcBar
  const drift = signal.close - first.open
  return (direction === 'LONG' ? drift > 0 : drift < 0) ? 'CHANNEL' : 'NONE'
}
