import type { CardOrder, ThreadedCard } from '../../../shared/attach/thread.ts'

/**
 * **Where a dragged card would land** (FEED-MOVE-1, D-1184; his rulings of 2026-11-30 13:40 and 2026-12-01 22:38) — pure: the
 * rows as the list draws them in, the two cards it would stand between out, and where the line for it is drawn.
 *
 * One drag has two targets, told apart by where on a row it is let go: **the 8 px at a row's top and bottom edge** are the gap
 * beside it, the rest of the row is the card itself (the attach). A gap is only ever **between two threads**, or at an end of
 * the list: where a thread goes on, the edge belongs to the card, as before.
 */

/** A row's own block padding (`--space-2`): the gap is what the two rows leave empty anyway. The one number — his to change by eye. */
export const EDGE_PX = 8

export type Edge = 'top' | 'middle' | 'bottom'

/** `y` as the pointer gives it, `box` as the browser measures the row. */
export function edgeAt(y: number, box: { readonly top: number; readonly height: number }): Edge {
  const down = y - box.top
  if (down < EDGE_PX) return 'top'
  return box.height - down <= EDGE_PX ? 'bottom' : 'middle'
}

/** The two cards it lands between, as the day happened — the route's own words; null is that end of the day. */
export interface Neighbours {
  readonly older_id: string | null
  readonly newer_id: string | null
}

/** Over the top of a row between two threads, or just inside the list's first or last one — the list cuts off what is outside it. */
export type LinePlace = 'between' | 'first' | 'last'

export interface FeedGap extends Neighbours {
  readonly line: { readonly cardId: string; readonly place: LinePlace }
}

/** A row of the list as `feedThreads` draws it. */
export type DrawnRow = Pick<ThreadedCard<{ readonly id: string }>, 'card' | 'depth'>

/** Above and below are the screen's; older and newer are the day's. Turned newest first, the card above is the newer one. */
export function neighboursOf(above: string | null, below: string | null, order: CardOrder): Neighbours {
  return order === 'oldest' ? { older_id: above, newer_id: below } : { older_id: below, newer_id: above }
}

/**
 * The gap at `edge` of the row of `cardId`, for the card `movedId`. `'own'` — beside the moved card's own thread, where a drop
 * would change nothing: no line, no target. Null — no gap there: the middle of a card, or an edge inside a thread.
 */
export function gapAt(rows: readonly DrawnRow[], cardId: string, edge: Edge, movedId: string, order: CardOrder): FeedGap | 'own' | null {
  const at = rows.findIndex(({ card }) => card.id === cardId)
  if (at === -1 || edge === 'middle') return null
  const boundary = edge === 'top' ? at : at + 1
  const next = rows[boundary]
  if (next !== undefined && next.depth !== 0) return null
  const above = rows.slice(0, boundary).findLast(({ depth }) => depth === 0)?.card.id ?? null
  const below = next?.card.id ?? null
  if (above === movedId || below === movedId) return 'own'
  return {
    ...neighboursOf(above, below, order),
    line: { cardId: below ?? cardId, place: boundary === 0 ? 'first' : below === null ? 'last' : 'between' },
  }
}
