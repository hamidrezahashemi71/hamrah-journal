import type { BlockLots } from './lots-rule.ts'

/**
 * **What a plan form is told of the block it opens from, and no save sends** (SCAN-2, D-1267): the block's own lots, which only
 * lower the journal's size, the broker's day its expiry is on, and the broker's clock as it was known when the block was read. What a save does send of it is the marker (`card-outside.ts`).
 */
export interface OutsideTerms {
  readonly lots: BlockLots | null
  readonly expiryDay: string | null
  /** The broker's wall clock less UTC, in seconds; null when it was not known — and then no block with an expiry is read. */
  readonly brokerOffsetSeconds: number | null
}
