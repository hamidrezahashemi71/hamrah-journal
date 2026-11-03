/**
 * Where a card sits. Pure — the repository fetches, this decides.
 */

/**
 * The index a new card gets at the end of a day.
 *
 * `getMaxSortIndex` returns null for an empty day, and the first card is 0. The "+1" lives here
 * rather than in the repository so that "what position does the next card take" is a single
 * decision, not a piece of arithmetic repeated at each call site.
 */
export function nextSortIndex(maxSortIndex: number | null): number {
  return maxSortIndex === null ? 0 : maxSortIndex + 1
}

/** The order cards are shown in — `shared/card-order.ts`'s, where the client reads it too (LIVE-1). */
export { compareCards, type OrderableCard } from '../../shared/card-order.ts'
