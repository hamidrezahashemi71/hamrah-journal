import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED } from '../../../shared/schemas/stats-expectancy.ts'
import { scaledRatio } from './arithmetic.ts'

/**
 * **The bootstrap interval of a mean — seeded, integer, the same every read** (STATS-1C A1, D-986). The owner asked for
 * an expectancy that is never a bare mean and gives the same interval for the same journal: so no `Math.random` (the
 * folder's purity test forbids it), only this 32-bit generator from a fixed seed, over values in a fixed order.
 *
 * Percentile method: `resamples` times, `n` values drawn with replacement; each resample's SUM is an integer (no mean is
 * kept as a fraction); the sums sorted; the 2.5th and 97.5th percentiles are the sums at k and B − 1 − k (k = B ÷ 40,
 * 250 of 10 000), each ÷ n half away from zero (`scaledRatio`). A draw's index is ⌊u × n ÷ 2³²⌋ — exact, since u × n
 * stays under 2⁵³ and 2³² is a power of two.
 */
export interface Interval {
  readonly low: number
  readonly high: number
}

const TWO_POW_32 = 4_294_967_296
/** u × n must stay under 2⁵³ for ⌊u × n ÷ 2³²⌋ to be exact: n under 2²¹. */
const MAX_N = 2_097_152
/** 2.5 % of the resamples in each tail: k = B ÷ 40 (the DATA_DICTIONARY's line reads it from here). */
export const TAIL_DIVISOR = 40

/** mulberry32: one 32-bit unsigned integer per call, from a 32-bit seed. Integer operations only. */
export function generator(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return (mixed ^ (mixed >>> 14)) >>> 0
  }
}

/** The 95 % interval of the mean of `values` (integers, in their own unit); null under two values. */
export function meanInterval(values: readonly number[], resamples: number = BOOTSTRAP_RESAMPLES, seed: number = BOOTSTRAP_SEED): Interval | null {
  const n = values.length
  if (n < 2) return null
  if (n >= MAX_N) throw new Error(`a bootstrap of ${String(n)} values would leave the exact index (u × n < 2⁵³)`) // data-integrity-reviewer m5
  if (resamples % TAIL_DIVISOR !== 0) throw new Error(`resamples must be a multiple of ${String(TAIL_DIVISOR)}: ${String(resamples)}`)
  const next = generator(seed)
  const sums: number[] = []
  // Every index below is under its array's length (a draw is ⌊u × n ÷ 2³²⌋ < n; k < B − 1 − k < B): each `?? 0` is the
  // type checker's, never taken — no value is ever read as zero.
  for (let draw = 0; draw < resamples; draw += 1) {
    let sum = 0
    for (let pick = 0; pick < n; pick += 1) sum += values[Math.floor((next() * n) / TWO_POW_32)] ?? 0
    sums.push(sum)
  }
  sums.sort((a, b) => a - b)
  const k = resamples / TAIL_DIVISOR
  return { low: scaledRatio(sums[k] ?? 0, 1, n), high: scaledRatio(sums[resamples - 1 - k] ?? 0, 1, n) }
}
