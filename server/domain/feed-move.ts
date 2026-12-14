import type { CardKindId } from '../../shared/card-kinds/types.ts'
import { compareKeys, feedKey, feedThreads, ownKey, type FeedCard } from '../../shared/feed-move/order.ts'
import { moveRefusal, type MoveRefusal } from '../../shared/feed-move/rules.ts'
import { FeedPlaceSchema, utcText, type FeedPlace } from '../../shared/schemas/feed-place.ts'

/**
 * **Where a moved card stands** (FEED-MOVE-1, D-1181) — the decision, pure: the day's cards are handed in as the caller read
 * them, nothing here reads or writes. A place is the neighbour's instant and an index strictly between two positions at it; it
 * names no other card, so nothing done to a neighbour later can move or break it, and no other card is written to make room.
 *
 * What MetaTrader wrote can never be taken past another such card by a move: those kinds hold no place (the table's CHECK), a
 * card that carries one does not move (`HOLDS_RECORD`), and a move writes one card's two columns — so their keys, and the order
 * of their threads, are the same before and after (`feed-move.test.ts` asks it after every move, put-back and undone detach).
 */
export interface MovingCard extends FeedCard {
  readonly kind: CardKindId
}

export type MoveDecision = { readonly refusal: MoveRefusal } | { readonly refusal: null; readonly place: FeedPlace | null }

/** The two cards he dropped it between, as the day happened — null is that end of the day. */
export interface Gap {
  readonly olderId: string | null
  readonly newerId: string | null
}

export interface DayFacts {
  /** The day's live cards, the moved one among them. */
  readonly live: readonly FeedCard[]
  /** Every card of the day in every state: one in the bin comes back to where it stood, so its position is taken. */
  readonly everyState: readonly FeedCard[]
  /** The kinds that hang under the moved card at any depth, in every state and on every day. */
  readonly kindsUnder: readonly CardKindId[]
}

/**
 * **An index strictly between `lo` and `hi`** (null is open), never a whole number — those are the cards' own positions — and
 * never past one in `taken`. Halved **while** it is whole: once is not enough (2 and 6 give 4, then 3). Null when a real number
 * holds nothing more between the two, some fifty drops into one spot.
 */
export function placeBetween(lo: number | null, hi: number | null, taken: readonly number[]): number | null {
  const inside = taken.filter((index) => (lo === null || index > lo) && (hi === null || index < hi))
  let [low, high] = [lo, hi]
  if (inside.length > 0 && low !== null) high = Math.min(...inside)
  else if (inside.length > 0) low = Math.max(...inside)
  if (low === null) return high === null ? null : Math.floor(high) - 0.5
  if (high === null) return Number.isInteger(low) ? low + 0.5 : Math.floor(low) + 1.5
  let middle = (low + high) / 2
  while (low < middle && middle < high && Number.isInteger(middle)) middle = (low + middle) / 2
  return low < middle && middle < high && !Number.isInteger(middle) ? middle : null
}

/** The positions in use at one instant by every other card of the day. */
const takenAt = (cards: readonly FeedCard[], movedId: string, at: number): number[] =>
  cards.filter((one) => one.id !== movedId).map(feedKey).filter((key) => key.at === at).map((key) => key.index)

/**
 * His drop between two threads: refused, or the place it gives the card — null when that gap is where its own time would put it,
 * so a card dropped back home is an unmoved card again.
 */
export function decideMove(card: MovingCard, { olderId, newerId }: Gap, { live, everyState, kindsUnder }: DayFacts): MoveDecision {
  const refusal = moveRefusal(card, kindsUnder)
  if (refusal !== null) return { refusal }
  const roots = feedThreads(live, 'oldest').filter(({ depth, card: one }) => depth === 0 && one.id !== card.id).map(({ card: one }) => one)
  const gap = olderId === null ? 0 : roots.findIndex((one) => one.id === olderId) + 1
  const [older, newer] = [roots[gap - 1], roots[gap]]
  if ((older?.id ?? null) !== olderId || (newer?.id ?? null) !== newerId) return { refusal: 'DAY_CHANGED' }

  const own = ownKey(card)
  if (gap === roots.filter((one) => compareKeys(feedKey(one), own) < 0).length) return { refusal: null, place: null }
  const [from, to] = [older === undefined ? null : feedKey(older), newer === undefined ? null : feedKey(newer)]
  const at = from?.at ?? to?.at
  if (at === undefined) return { refusal: 'DAY_CHANGED' } // both ends of a day that holds no other card: its own gap, answered above
  const index = placeBetween(from?.index ?? null, to !== null && to.at === at ? to.index : null, takenAt(everyState, card.id, at))
  // The table's own words for a place, asked before it is written: an instant past the year 9999 (a hand-edited file's) has no spelling there.
  const place = FeedPlaceSchema.safeParse({ at: utcText(at), index })
  return place.success ? { refusal: null, place: place.data } : { refusal: 'NO_ROOM' }
}

/** The place a card holds, or null — at its own time. */
export const placeOf = (card: FeedCard): FeedPlace | null =>
  card.moved_to_at === null || card.moved_to_index === null ? null : { at: card.moved_to_at, index: card.moved_to_index }
const samePlace = (a: FeedPlace | null, b: FeedPlace | null): boolean => (a === null || b === null ? a === b : a.at === b.at && a.index === b.index)

/**
 * The fifteen seconds' undo: back to the place the move said it held before. **Asked everything a move is asked** — a trade may
 * have been dropped on it since — and only while it still stands where that move left it (`insteadOf`, and the day and the time it
 * had: his edit of either has said where it belongs), on a position no other card of the day has taken since. Places are compared
 * as the column spells them, one spelling an instant (D-1179); the time as an instant.
 */
export function decidePutBack(
  card: MovingCard & { readonly day: string },
  { place, insteadOf, day, occurredAt }: { readonly place: FeedPlace | null; readonly insteadOf: FeedPlace | null; readonly day: string; readonly occurredAt: string },
  { everyState, kindsUnder }: Omit<DayFacts, 'live'>,
): MoveDecision {
  const refusal = moveRefusal(card, kindsUnder)
  if (refusal !== null) return { refusal }
  if (card.day !== day || Date.parse(card.occurred_at) !== Date.parse(occurredAt)) return { refusal: 'DAY_CHANGED' }
  if (!samePlace(placeOf(card), insteadOf)) return { refusal: 'DAY_CHANGED' }
  if (place !== null && takenAt(everyState, card.id, Date.parse(place.at)).includes(place.index)) return { refusal: 'DAY_CHANGED' }
  return { refusal: null, place }
}
