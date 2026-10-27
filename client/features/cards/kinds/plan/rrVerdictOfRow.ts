import type { GateRow } from '../../../../../shared/executor/send-gates.ts'
import { targetReaching, type RrBelowMin, type RrMissing, type RuleVerdict } from '../../../../../shared/position-checks.ts'

/**
 * **The R:R note's verdict, read off the S2 row** (owner's ruling 2026-10-27, D-770). Pure. The row decides — its
 * minimum is the setup's or the account's, as the send dialog's — and the note keeps D-220's three appearances:
 * kept, broken with the target that reaches the floor, or not checked and why. The note's order of answers is
 * `position-checks.ts`'s own: no position says nothing, then the floor, then the target.
 */
export function rrVerdictOfRow(row: GateRow, prices: { entryScaled: number | null; stopScaled: number | null; targetScaled: number | null }): RuleVerdict<RrBelowMin, RrMissing> {
  const { entryScaled: entry, stopScaled: stop, targetScaled: target } = prices
  if (entry === null || stop === null || entry === stop) return { state: 'unchecked', missing: 'no-position' }
  const { reason } = row
  if (reason.key === 'rr-unset') return { state: 'unchecked', missing: 'no-floor' }
  if (reason.key === 'rr-ok') return { state: 'within', limit: reason.min_hundredths, actual: reason.rr_hundredths }
  if (reason.key !== 'rr-below') return { state: 'unchecked', missing: 'no-floor' }
  if (target === null) return { state: 'unchecked', missing: 'no-target' }
  return {
    state: 'broken',
    finding: { limitHundredths: reason.min_hundredths, actualHundredths: reason.rr_hundredths, targetAtLimitScaled: targetReaching(entry, stop, reason.min_hundredths) },
  }
}
