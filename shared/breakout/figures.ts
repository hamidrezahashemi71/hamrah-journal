import type { Direction } from '../schemas/primitives.ts'
import { trueRangeSum, type OhlcBar } from '../sp2l/bars.ts'
import { floorDiv, nearestDiv } from '../sp2l/params.ts'
import { BP, BREAKOUT_RULES, type BreakoutRules } from './rules.ts'

/**
 * **The bar figures of a breakout snapshot** (BRK-1, D-867). Pure, whole numbers only: every ratio is multiplied out
 * over one denominator and truncated toward zero, so the figure never claims more than the bars hold.
 *
 * `rows` are the M5 rows the moment can see (`rowsAt`), oldest first; the last is the **signal bar** — the bar that had
 * just closed when he saved the plan or took the trade. ATR is Σ of 14 true ranges kept whole (`atrSum`, as SP2L keeps
 * it), so a ratio to ATR is `x · 14 · BP / atrSum`.
 */

/** `n / d` truncated toward zero, d > 0 — a signed figure keeps its sign and never rounds away from it; never a −0. */
export function truncDiv(n: number, d: number): number {
  return n < 0 ? 0 - floorDiv(-n, d) : floorDiv(n, d)
}

/** Σ of the 14 true ranges ending at the signal bar; null with fewer rows, or a market that did not move at all. */
export function atrSumOf(rows: readonly OhlcBar[], rules: BreakoutRules = BREAKOUT_RULES): number | null {
  const sum = trueRangeSum(rows, rows.length - 1, rules.atrBars)
  return sum === null || sum === 0 ? null : sum
}

/** ATR to the nearest tick, for reading — every ratio is worked from the exact sum. */
export const atrScaledOf = (atrSum: number, rules: BreakoutRules = BREAKOUT_RULES): number => nearestDiv(atrSum, rules.atrBars, false)

/** Mean range of the last 6 rows ÷ ATR, in bp (6000 = 0.60). */
export function compressionBp(rows: readonly OhlcBar[], atrSum: number, rules: BreakoutRules = BREAKOUT_RULES): number | null {
  if (rows.length < rules.recentBars) return null
  const ranges = rows.slice(-rules.recentBars).reduce((sum, row) => sum + row.high - row.low, 0)
  return floorDiv(ranges * rules.atrBars * BP, rules.recentBars * atrSum)
}

/** The signal bar's range ÷ ATR, in bp. */
export function barSizeBp(signal: OhlcBar, atrSum: number, rules: BreakoutRules = BREAKOUT_RULES): number {
  return floorDiv((signal.high - signal.low) * rules.atrBars * BP, atrSum)
}

/** The signal bar's body ÷ its range, in bp, signed: + when it closed in the card's direction. Null on a bar with no range. */
export function barBodyBp(signal: OhlcBar, direction: Direction): number | null {
  const range = signal.high - signal.low
  if (range === 0) return null
  const toward = direction === 'LONG' ? signal.close - signal.open : signal.open - signal.close
  return truncDiv(toward * BP, range)
}

/**
 * **Mean body overlap of the last 6 rows, in bp**: over the 5 consecutive pairs, the length the two bodies share ÷ the
 * smaller body. A body of no length (a doji) overlaps whole when its price lies inside the other body, else not at all.
 * Each pair truncated, then the mean.
 */
export function overlapBp(rows: readonly OhlcBar[], rules: BreakoutRules = BREAKOUT_RULES): number | null {
  if (rows.length < rules.recentBars) return null
  const recent = rows.slice(-rules.recentBars)
  let sum = 0
  for (let index = 1; index < recent.length; index += 1) sum += pairOverlapBp(recent[index - 1] as OhlcBar, recent[index] as OhlcBar)
  return floorDiv(sum, recent.length - 1)
}

function pairOverlapBp(a: OhlcBar, b: OhlcBar): number {
  const [aLow, aHigh] = [Math.min(a.open, a.close), Math.max(a.open, a.close)]
  const [bLow, bHigh] = [Math.min(b.open, b.close), Math.max(b.open, b.close)]
  const smaller = Math.min(aHigh - aLow, bHigh - bLow)
  if (smaller === 0) {
    const [point, other] = aHigh === aLow ? [aLow, [bLow, bHigh]] : [bLow, [aLow, aHigh]]
    return point >= (other[0] as number) && point <= (other[1] as number) ? BP : 0
  }
  const shared = Math.max(0, Math.min(aHigh, bHigh) - Math.max(aLow, bLow))
  return floorDiv(shared * BP, smaller)
}
