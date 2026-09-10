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

/** Just enough of a card to order it. */
export interface OrderableCard {
  id: string
  occurred_at: string
  sort_index: number
}

/**
 * The order cards are shown in: the instant, then position within the day, then the id.
 *
 * Identical to the SQL `ORDER BY` in the cards repository, and to the order the balance is
 * accumulated in — they have to agree, or the running balance column would not line up with the
 * cards printed beside it.
 */
export function compareCards(a: OrderableCard, b: OrderableCard): number {
  if (a.occurred_at !== b.occurred_at) return a.occurred_at < b.occurred_at ? -1 : 1
  if (a.sort_index !== b.sort_index) return a.sort_index - b.sort_index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
