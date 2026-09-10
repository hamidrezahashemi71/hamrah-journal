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
 * The instants are compared as **instants**, not as strings. `occurred_at` carries a UTC offset
 * and is user-editable, so two cards can hold different offsets — and then the lexicographic
 * order of the two strings is not the order the events happened in:
 *
 *   2026-09-09T23:45:00+03:30  is 20:15Z
 *   2026-09-10T00:15:00+04:30  is 19:45Z  — earlier in real time, later as a string
 *
 * The SQL side uses `unixepoch(occurred_at, 'subsec')`, which produces exactly the same number
 * as `Date.parse` / 1000, so the two orderings cannot disagree. A test asserts that.
 */
export function compareCards(a: OrderableCard, b: OrderableCard): number {
  const at = Date.parse(a.occurred_at)
  const bt = Date.parse(b.occurred_at)
  if (at !== bt) return at - bt
  if (a.sort_index !== b.sort_index) return a.sort_index - b.sort_index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}
