import { parseDecimalToScaled } from '../price.ts'
import type { Direction } from '../schemas/primitives.ts'

/**
 * **The journal's SP2L hits against the reference script's, one by one** (SIG-C-SHADOW item 2, D-952). Pure, whole numbers.
 *
 * SIG-A's standard (D-854), as a function both a test and the research CLI use: the same (signal minute, side) set both ways,
 * E1 exact, and the SL within one tick of the reference's float and never inside it — ours is a fourteenth of a sum rounded
 * OUTWARD (D-853). The reference's prices are Python floats written as text, read to the millionth and truncated
 * (`4157.509999999999` → …509999), so "never inside" allows that one millionth.
 *
 * It names only WHAT differs. Why — the pass did not run that day, the bars changed, a tie at a threshold — is a finding the
 * research makes from evidence, never a guess written here.
 */

export const MICRO = 1_000_000

export interface JournalHit {
  readonly signal_time: number
  readonly side: Direction
  readonly e1_scaled: number
  readonly sl_scaled: number
}

export interface ReferenceHit {
  readonly signal_time: number
  readonly side: Direction
  readonly e1_micro: number
  readonly sl_micro: number
}

export type HitMismatch =
  | { readonly what: 'ONLY_JOURNAL'; readonly journal: JournalHit }
  | { readonly what: 'ONLY_REFERENCE'; readonly reference: ReferenceHit }
  | { readonly what: 'E1'; readonly journal: JournalHit; readonly reference: ReferenceHit }
  /** `outward_micro`: how far ours lies beyond the reference's stop, in millionths — inside it when negative. */
  | { readonly what: 'SL'; readonly journal: JournalHit; readonly reference: ReferenceHit; readonly outward_micro: number }

/** A non-negative decimal written by Python, to the millionth, truncated: `4155.245714285714` → 4155245714. */
export function microOf(text: string): number {
  const [whole = '', fraction = ''] = text.split('.')
  return parseDecimalToScaled(`${whole}.${fraction.slice(0, 6).padEnd(6, '0')}`, MICRO, 'reference price')
}

const keyOf = (hit: { readonly signal_time: number; readonly side: Direction }): string => `${String(hit.signal_time)} ${hit.side}`

/** Every difference between the two lists, in time order (`priceScale`: the journal's prices' scale, a power of ten ≤ 10⁶). */
export function diffHits(journal: readonly JournalHit[], reference: readonly ReferenceHit[], priceScale: number): readonly HitMismatch[] {
  if (MICRO % priceScale !== 0) throw new Error(`a price scale of ${String(priceScale)} does not divide a millionth`)
  const tick = MICRO / priceScale
  const theirs = new Map(reference.map((hit) => [keyOf(hit), hit]))
  const ours = new Set(journal.map(keyOf))
  const found: { readonly at: number; readonly mismatch: HitMismatch }[] = []
  for (const hit of journal) {
    const match = theirs.get(keyOf(hit))
    if (match === undefined) {
      found.push({ at: hit.signal_time, mismatch: { what: 'ONLY_JOURNAL', journal: hit } })
      continue
    }
    if (hit.e1_scaled * tick !== match.e1_micro) found.push({ at: hit.signal_time, mismatch: { what: 'E1', journal: hit, reference: match } })
    const outward = hit.side === 'LONG' ? match.sl_micro - hit.sl_scaled * tick : hit.sl_scaled * tick - match.sl_micro
    if (outward < -1 || outward >= tick) found.push({ at: hit.signal_time, mismatch: { what: 'SL', journal: hit, reference: match, outward_micro: outward } })
  }
  for (const hit of reference) {
    if (!ours.has(keyOf(hit))) found.push({ at: hit.signal_time, mismatch: { what: 'ONLY_REFERENCE', reference: hit } })
  }
  return found.sort((a, b) => a.at - b.at).map(({ mismatch }) => mismatch)
}
