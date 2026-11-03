/**
 * **The order the day's cards are drawn in** — moved here from `server/domain/ordering.ts` (LIVE-1) when the client
 * came to need it too: a card may be dropped only on a card above it (AMENDMENT A), and "above" is this order, on the
 * server that refuses and the client that offers alike. One function, so the two cannot disagree.
 */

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
