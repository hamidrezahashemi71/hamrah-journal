import { formatScaled } from '../../../shared/price.ts'

/** Basis points per percent — `530` is `5.30%`. */
const BP_PER_PERCENT = 100

export type ChangeTone = 'plain' | 'profit' | 'loss'

/** The colour a change since the start reads in: zero is neither a gain nor a loss. */
export function changeTone(bp: number): ChangeTone {
  return bp > 0 ? 'profit' : bp < 0 ? 'loss' : 'plain'
}

/**
 * A change since the start, signed, for the month header's tile (HEADER-1, D-558): `530` → `+5.30%`, `-120` →
 * `−1.20%` (the minus sign `Money` uses), `0` → `0.00%`. Shown inside `dir="ltr"`, so in a right-to-left page the
 * sign stays in front of the digits. Integer arithmetic only (rule 1).
 */
export function signedPercent(bp: number): string {
  const sign = bp > 0 ? '+' : bp < 0 ? '−' : ''
  return `${sign}${formatScaled(Math.abs(bp), BP_PER_PERCENT)}%`
}

/** A fall from the high, unsigned: it is a distance, and `0.00%` is a new high. */
export function plainPercent(bp: number): string {
  return `${formatScaled(bp, BP_PER_PERCENT)}%`
}
