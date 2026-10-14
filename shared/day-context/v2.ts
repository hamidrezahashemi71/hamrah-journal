import { alignmentOf, contextAt, type Alignment, type ContextCall } from './alignment.ts'

/**
 * **v2: a context weight suggested by his own trades** (CTX-1 item 6, D-563). Computation only, and fenced by the
 * scope ruling: it answers one suggested weight per bucket and the two counts that gate it — no rate, no expectancy,
 * no interval, no page. It is offered beside his v1 weight only when both counts are 20 or more, and only ever fills
 * the box: he saves it, or not.
 *
 * Per alignment bucket, over closed trades that have an R:
 *
 *   p   = (wins + 1) / (n + 2)                      shrunk toward ½ — a bucket of three trades says little
 *   b   = avg_win_R / avg_loss_R
 *   f*  = p − (1 − p) / b,  and 0 when that is ≤ 0  (no wins: 0; no losses: f* = p)
 *   w   = clamp(f*_bucket / f*_with, 0, 1)
 *
 * **Exact.** Every term is a ratio of integers (R is in hundredths), carried as a BigInt fraction to one floor at the
 * end — the weight is a `_bp` and is never a float. A break-even trade (R = 0) counts in n and in neither average.
 */
export const SUGGESTION_MIN_TRADES = 20

/** One closed trade as v2 reads it: which bucket, and its R. */
export interface BucketRow {
  readonly alignment: Alignment
  readonly r_hundredths: number
}

/** A closed trade with an R, and the instant and journal day it was filled on. */
export interface ClosedTrade {
  readonly direction: 'LONG' | 'SHORT'
  readonly day: string
  readonly occurred_at: string
  readonly r_hundredths: number
}

/** Each trade into the bucket of the call in force at its fill — on its own day — or UNSET, which v2 never weighs. */
export function bucketRows(trades: readonly ClosedTrade[], calls: readonly (ContextCall & { readonly day: string })[]): BucketRow[] {
  return trades.map((trade) => ({
    alignment: alignmentOf(trade.direction, contextAt(calls.filter((call) => call.day === trade.day), Date.parse(trade.occurred_at))?.context ?? null),
    r_hundredths: trade.r_hundredths,
  }))
}

interface Fraction { readonly num: bigint; readonly den: bigint }

/** p = (wins + 1) / (n + 2): with no trades at all, ½. */
export function shrunkWinRate(wins: number, n: number): { readonly num: number; readonly den: number } {
  return { num: wins + 1, den: n + 2 }
}

/** f* of one bucket, as an exact fraction ≥ 0. */
export function kellyFraction(rs: readonly number[]): Fraction {
  const wins = rs.filter((r) => r > 0)
  const losses = rs.filter((r) => r < 0)
  if (wins.length === 0) return { num: 0n, den: 1n }
  const p = shrunkWinRate(wins.length, rs.length)
  if (losses.length === 0) return { num: BigInt(p.num), den: BigInt(p.den) }
  const winSum = BigInt(wins.reduce((total, r) => total + r, 0))
  const lossSum = BigInt(-losses.reduce((total, r) => total + r, 0))
  const [W, L, N] = [BigInt(wins.length), BigInt(losses.length), BigInt(rs.length)]
  // p − (1 − p)/b with b = (winSum/W)/(lossSum/L): over the common denominator (N + 2) · winSum · L.
  const num = BigInt(p.num) * winSum * L - (N - W + 1n) * lossSum * W
  return num <= 0n ? { num: 0n, den: 1n } : { num, den: BigInt(p.den) * winSum * L }
}

export interface Suggestion {
  /** The weight his trades suggest for this bucket, or null when the with-the-context bucket has no edge to divide by. */
  readonly suggested_bp: number | null
  readonly n_bucket: number
  readonly n_with: number
  /** Both counts at the gate, and a weight to offer. */
  readonly offered: boolean
}

export function suggestion(rows: readonly BucketRow[], bucket: 'RANGE' | 'AGAINST'): Suggestion {
  const of = (alignment: Alignment): number[] => rows.filter((row) => row.alignment === alignment).map((row) => row.r_hundredths)
  const [mine, withs] = [of(bucket), of('WITH')]
  const [fb, fw] = [kellyFraction(mine), kellyFraction(withs)]
  const suggested_bp = fw.num === 0n ? null : Number(clampBp((10_000n * fb.num * fw.den) / (fb.den * fw.num)))
  return {
    suggested_bp, n_bucket: mine.length, n_with: withs.length,
    offered: suggested_bp !== null && mine.length >= SUGGESTION_MIN_TRADES && withs.length >= SUGGESTION_MIN_TRADES,
  }
}

const clampBp = (bp: bigint): bigint => (bp < 0n ? 0n : bp > 10_000n ? 10_000n : bp)
