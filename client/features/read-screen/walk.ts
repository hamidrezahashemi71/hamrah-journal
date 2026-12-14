import type { CardOrder } from '../../../shared/attach/thread.ts'
import { feedThreads, type FeedCard } from '../../../shared/feed-move/order.ts'

/**
 * **The order ←/→ and a swipe walk the day in** (READ-1, ruling (c)) — the feed's own (`feedThreads`): a card, then the
 * cards drawn under it, each on its own clean screen, then the next card of the day. Never the children inline. In the
 * order he chose for the list (UX-10A item 2): newest thread first unless he turned it, so → is always the card below.
 */
export function walkOrder(cards: readonly FeedCard[], order: CardOrder): string[] {
  return feedThreads(cards, order).map(({ card }) => card.id)
}

/** The card one step on from `id` — or null at either end of the day, where a step goes nowhere. */
export function walkStep(order: readonly string[], id: string, step: 1 | -1): string | null {
  const at = order.indexOf(id)
  return at === -1 ? null : (order[at + step] ?? null)
}
