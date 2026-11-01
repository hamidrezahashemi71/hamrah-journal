import type { BreakoutLevelSource } from '../schemas/breakout.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { floorDiv } from '../sp2l/params.ts'
import { BREAKOUT_RULES, type BreakoutRules } from './rules.ts'

/**
 * **The levels a breakout snapshot measures against** (BRK-1, the owner's plan-mode ruling 2 of 2026-11-01, D-868).
 * Pure, whole numbers.
 *
 * A **swing** is an M5 row whose high (low) is strictly above (below) the highs (lows) of the 2 rows on each side — so it
 * is known only from the second later row's close (R4): the last two rows the moment can see are never swings yet. Only
 * the last 120 rows are looked in. The **band** of a level is ± ¼ × ATR, compared multiplied out: `|x − level| ≤ atrSum /
 * (14 · 4)` is `56 · |x − level| ≤ atrSum`.
 */
export interface Swing {
  readonly side: 'HIGH' | 'LOW'
  readonly price: number
  readonly index: number
}

/** The last 120 rows, or null when the moment cannot see that many — the window the brief names, never a shorter one. */
export function windowOf(rows: readonly OhlcBar[], rules: BreakoutRules = BREAKOUT_RULES): readonly OhlcBar[] | null {
  return rows.length < rules.windowBars ? null : rows.slice(-rules.windowBars)
}

export function swingsOf(window: readonly OhlcBar[], rules: BreakoutRules = BREAKOUT_RULES): readonly Swing[] {
  const swings: Swing[] = []
  for (let index = rules.swingSide; index < window.length - rules.swingSide; index += 1) {
    const row = window[index] as OhlcBar
    const around = [...window.slice(index - rules.swingSide, index), ...window.slice(index + 1, index + 1 + rules.swingSide)]
    if (around.every((other) => row.high > other.high)) swings.push({ side: 'HIGH', price: row.high, index })
    if (around.every((other) => row.low < other.low)) swings.push({ side: 'LOW', price: row.low, index })
  }
  return swings
}

const withinBand = (distance: number, atrSum: number, rules: BreakoutRules): boolean =>
  rules.tolerance.den * rules.atrBars * Math.abs(distance) <= rules.tolerance.num * atrSum

/** Whether a row's range meets the level's band. */
const meets = (row: OhlcBar, level: number, atrSum: number, rules: BreakoutRules): boolean =>
  (row.low <= level || withinBand(row.low - level, atrSum, rules)) && (row.high >= level || withinBand(level - row.high, atrSum, rules))

/** **Touches**: the visits to the level's band in the window — a run of consecutive rows meeting it counts once. */
export function touchCount(window: readonly OhlcBar[], level: number, atrSum: number, rules: BreakoutRules = BREAKOUT_RULES): number {
  let visits = 0
  let inside = false
  for (const row of window) {
    const now = meets(row, level, atrSum, rules)
    if (now && !inside) visits += 1
    inside = now
  }
  return visits
}

/** What the card says its barrier is: a plan's own entry, its plan's for a trade recorded from one — or look for a swing. */
export type Barrier = { readonly from: 'PLAN_ENTRY'; readonly entry: number | null } | { readonly from: 'SWING' }

export interface Level {
  readonly source: BreakoutLevelSource
  readonly scaled: number | null
}

/**
 * **The level in play.** A plan's entry (or a recorded plan's, for its trade) is `PLAN_ENTRY` without a bar; a trade
 * with no plan takes the swing nearest its entry when one lies inside the band (`SWING`, the later of two as near), else
 * `NONE`; no entry is `NONE`. A swing needs the window: without it the source is unknown (null), not `NONE`.
 */
export function levelOf(barrier: Barrier, entry: number | null, swings: readonly Swing[] | null, atrSum: number | null, rules: BreakoutRules = BREAKOUT_RULES): Level | null {
  if (barrier.from === 'PLAN_ENTRY') return barrier.entry === null ? { source: 'NONE', scaled: null } : { source: 'PLAN_ENTRY', scaled: barrier.entry }
  if (entry === null) return { source: 'NONE', scaled: null }
  if (swings === null || atrSum === null) return null
  const near = swings.filter((swing) => withinBand(swing.price - entry, atrSum, rules))
  const nearest = near.reduce<Swing | null>((best, swing) => {
    if (best === null) return swing
    const [a, b] = [Math.abs(swing.price - entry), Math.abs(best.price - entry)]
    return a < b || (a === b && swing.index > best.index) ? swing : best
  }, null)
  return nearest === null ? { source: 'NONE', scaled: null } : { source: 'SWING', scaled: nearest.price }
}

/**
 * **Room**: from the entry to the nearest opposing swing beyond it — the lowest swing high above a LONG's entry, the
 * highest swing low below a SHORT's — in R of the card's own stop, hundredths, truncated. Null with no stop, a stop on
 * the entry, or no such swing in the window.
 */
export function roomRHundredths(direction: Direction, entry: number, stop: number | null, swings: readonly Swing[]): number | null {
  if (stop === null || stop === entry) return null
  const long = direction === 'LONG'
  const beyond = swings.filter((swing) => (long ? swing.side === 'HIGH' && swing.price > entry : swing.side === 'LOW' && swing.price < entry))
  if (beyond.length === 0) return null
  const nearest = long ? Math.min(...beyond.map((swing) => swing.price)) : Math.max(...beyond.map((swing) => swing.price))
  return floorDiv(Math.abs(nearest - entry) * 100, Math.abs(entry - stop))
}
