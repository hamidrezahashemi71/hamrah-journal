import type { Card } from './schemas/card.ts'

/**
 * **"1.65 of 3.30": the part of a position one closing deal closed** (UX-5, D-498) — derived on every read from two
 * stored facts and stored nowhere: the result's own `closed_volume_lots_hundredths` (0028, its deal's volume) and the
 * volume of the `#trade` it settles. Pure: no SQL, no clock (rule 8). Both figures are integer hundredths of a lot.
 *
 * **Only a part is a part.** A result that closed the whole trade has none — "3.30 of 3.30" on every ordinary close is
 * a line that says nothing, and a journal is read by scanning (`scope-warden`'s cut; UX rule 9). The volume is stored
 * on every synced result all the same, so showing more later is a change to this function alone.
 *
 * **Unknown is not a part either**: a result with no volume read, a result that settles nothing, a trade he typed with
 * no volume. And a close larger than the trade's own volume is not explained here — a position scaled into under one
 * ticket is several `#trade`s (pyramid legs), and which leg a close belongs to is not this function's to guess.
 *
 * Not money, and no part of P/L or R: `shared/trade-outcome.ts` does not read it.
 */
export interface ClosedPart {
  /** What this result's deal closed, 1 = 0.01 lot. */
  readonly closed: number
  /** The whole trade's volume, 1 = 0.01 lot. Always more than `closed`. */
  readonly of: number
}

/** The part each settling card closed, keyed by that card's id. A card that closed the whole, or nothing known, has no key. */
export type ClosedParts = Readonly<Record<string, ClosedPart>>

export function closedPart(
  result: Pick<Card, 'closed_volume_lots_hundredths'>,
  trade: Pick<Card, 'volume_lots_hundredths'> | undefined,
): ClosedPart | null {
  const closed = result.closed_volume_lots_hundredths
  const of = trade?.volume_lots_hundredths ?? null
  if (closed === null || of === null) return null
  return closed < of ? { closed, of } : null
}

/**
 * Every part a read can show, in one pass — what the day read sends beside its cards (`day-attachments.ts`), as
 * `exitSlippages` does. Names no kind: a card that settles another is found by its link.
 */
export function closedParts(
  settling: readonly Pick<Card, 'id' | 'settles_card_id' | 'closed_volume_lots_hundredths'>[],
  settled: readonly Pick<Card, 'id' | 'volume_lots_hundredths'>[],
): ClosedParts {
  const found: Record<string, ClosedPart> = {}
  for (const card of settling) {
    const part = closedPart(card, settled.find((one) => one.id === card.settles_card_id))
    if (part !== null) found[card.id] = part
  }
  return found
}
