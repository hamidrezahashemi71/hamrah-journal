import { orderThreads, threadCards, type CardOrder, type ThreadedCard } from '../attach/thread.ts'
import type { OrderableCard } from '../card-order.ts'
import type { FeedPlace } from '../schemas/feed-place.ts'
import { nowIsoWithOffset } from '../time.ts'

/**
 * **The order his day is READ in: its time, or the place he moved a card to** (FEED-MOVE-1, D-1180; his rulings of 2026-11-30
 * 13:40) — one function for the list and the read screen's ← →, so the two cannot differ, and one key for what "older in the
 * list" means to the attach, on the page that offers and the server that refuses. Pure.
 *
 * Only these read it. The server's `ORDER`, `compareCards`, the balance, the exports and the statistics stay by time: the order
 * is his reading order, the time stays the truth. A day with no moved card reads exactly as `compareCards` orders it.
 */
export interface FeedCard extends OrderableCard {
  readonly moved_to_at: string | null
  readonly moved_to_index: number | null
  readonly attached_to_card_id: string | null
}

/** Where a card stands: the instant (ms), the position at it, the id — its own, or its place's. */
export interface FeedKey {
  readonly at: number
  readonly index: number
  readonly id: string
}

/** Its own time's key, whatever place he gave it. */
export function ownKey(card: OrderableCard): FeedKey {
  return { at: Date.parse(card.occurred_at), index: card.sort_index, id: card.id }
}

export function feedKey(card: FeedCard): FeedKey {
  return card.moved_to_at === null || card.moved_to_index === null ? ownKey(card) : { at: Date.parse(card.moved_to_at), index: card.moved_to_index, id: card.id }
}

/** The place a card holds, as the route and the two columns say it — or null, at its own time. */
export const placeOf = (card: FeedCard): FeedPlace | null =>
  card.moved_to_at === null || card.moved_to_index === null ? null : { at: card.moved_to_at, index: card.moved_to_index }

export function compareKeys(a: FeedKey, b: FeedKey): number {
  if (a.at !== b.at) return a.at - b.at
  if (a.index !== b.index) return a.index - b.index
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** The day's cards in the order the list reads them, oldest first, before any is drawn under another. */
export function inFeedOrder<T extends FeedCard>(cards: readonly T[]): T[] {
  return cards.toSorted((a, b) => compareKeys(feedKey(a), feedKey(b)))
}

/** **The day as the list draws it** — each thread whole (a moved card's children travel with it), in the order he chose. */
export function feedThreads<T extends FeedCard>(cards: readonly T[], order: CardOrder): ThreadedCard<T>[] {
  return orderThreads(threadCards(inFeedOrder(cards)), order)
}

/**
 * **Where the list DRAWS a card** — the latest of its own key and those of every card it hangs from: a child is never drawn
 * above its parent. `day` is the day's live cards, on both sides; a parent that is not among them (in the bin, filed on another
 * day) draws nothing and enters no key. Loop-safe, as the walk it follows.
 */
export function listKey(card: FeedCard, day: readonly FeedCard[]): FeedKey {
  const live = new Map(day.map((one) => [one.id, one]))
  const seen = new Set([card.id])
  let key = feedKey(card)
  let parent = card.attached_to_card_id === null ? undefined : live.get(card.attached_to_card_id)
  while (parent !== undefined && !seen.has(parent.id)) {
    seen.add(parent.id)
    const its = feedKey(parent)
    if (compareKeys(its, key) > 0) key = its
    parent = parent.attached_to_card_id === null ? undefined : live.get(parent.attached_to_card_id)
  }
  return key
}

/**
 * **The moment a card made under this one may open at** (UX-12 item 7, PLAN-DUP-1) — its own time, as it is written. Or, for a
 * card drawn later than that (he moved it, or moved what it hangs from), **the second after** where it is drawn, on this
 * machine's clock: a form reads its digits off the text, and at the very instant a new card's position could stand before the
 * place's — the attach would refuse the form's own default.
 */
export function listInstant(card: FeedCard, day: readonly FeedCard[]): string {
  const drawn = listKey(card, day)
  return compareKeys(drawn, ownKey(card)) <= 0 ? card.occurred_at : nowIsoWithOffset(new Date((Math.floor(drawn.at / 1000) + 1) * 1000))
}
