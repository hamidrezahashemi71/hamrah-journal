import type { Amount, MoneyR } from '../../../shared/schemas/stats.ts'

/**
 * **The statistics' integer arithmetic** (STATS-1A, D-896) — a sum, a mean and a ratio, each rounded half away from zero
 * with the sign put back and never `-0`, as `trade-outcome.ts`'s R and `excursion.ts`'s ratio round. No float is ever
 * kept: the one division happens inside `Math.round`, on integers.
 */
export interface Figure {
  readonly net_minor: number
  readonly r_hundredths: number | null
}

/** `|signed| × factor ÷ divisor`, rounded half away from zero, signed. The divisor is positive. */
export function scaledRatio(signed: number, factor: number, divisor: number): number {
  const scaled = Math.abs(signed) * factor
  if (!Number.isSafeInteger(scaled) || divisor <= 0) throw new Error(`cannot divide ${String(signed)} × ${String(factor)} by ${String(divisor)}`)
  const magnitude = Math.round(scaled / divisor)
  return signed < 0 && magnitude !== 0 ? -magnitude : magnitude
}

const BASIS_POINTS = 10_000

/** `part` of `whole` in basis points, half away from zero; null of nothing (no share of an empty group). */
export const shareBp = (part: number, whole: number): number | null => (whole === 0 ? null : scaledRatio(part, BASIS_POINTS, whole))

/**
 * **The median of integers** — the middle one, or for an even count the mean of the middle two, half away from zero
 * (STATS-1B: capture, speed, the entry distance). Null of none.
 */
export function medianOf(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const upper = sorted[Math.floor(sorted.length / 2)] ?? 0
  if (sorted.length % 2 === 1) return upper
  const lower = sorted[sorted.length / 2 - 1] ?? 0
  return scaledRatio(lower + upper, 1, 2)
}

/** Money and R summed over the same figures — R over the ones that have one, and null when none has (R5). */
export function sumOf(figures: readonly Figure[]): MoneyR {
  const inR = figures.flatMap((figure) => (figure.r_hundredths === null ? [] : [figure.r_hundredths]))
  return {
    net_minor: figures.reduce((total, figure) => total + figure.net_minor, 0),
    r_hundredths: inR.length === 0 ? null : inR.reduce((total, r) => total + r, 0),
    r_n: inR.length,
  }
}

/** A group's n, its sum, and its mean per trade — the money over n, the R over the r_n that had one; no mean of none. */
export function amountOf(figures: readonly Figure[]): Amount {
  const sum = sumOf(figures)
  const n = figures.length
  const per_trade = n === 0 ? null : {
    net_minor: scaledRatio(sum.net_minor, 1, n),
    r_hundredths: sum.r_hundredths === null ? null : scaledRatio(sum.r_hundredths, 1, sum.r_n),
    r_n: sum.r_n,
  }
  return { n, sum, per_trade }
}
