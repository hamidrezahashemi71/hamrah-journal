import { describe, expect, it } from 'vitest'

import { threadCards } from './thread.ts'

/**
 * **The day as the feed, the read screen and `day.md` draw it** (LIVE-1 AMENDMENT A) — worked by hand. Red-proofs, each
 * against this file alone: the cap removed (the chain's last depth red); the walk breadth-first (the order red);
 * `live_of_card_id` read instead of `attached_to_card_id` (the #live case red).
 */
const card = (id: string, attached_to_card_id: string | null = null, live_of_card_id: string | null = null) => ({ id, attached_to_card_id, live_of_card_id })
const drawn = (cards: readonly ReturnType<typeof card>[]) => threadCards(cards).map(({ card: one, depth, visualDepth, children }) => [one.id, depth, visualDepth, children])

describe('threadCards', () => {
  it('draws each card, then the cards under it in their own order, depth-first — the indent capped at two', () => {
    // a ← b ← c ← d (a chain of four), e under a, then f on its own; the day's order is a b e c f d.
    const cards = [card('a'), card('b', 'a'), card('e', 'a'), card('c', 'b'), card('f'), card('d', 'c')]
    expect(drawn(cards)).toEqual([
      ['a', 0, 0, 2],
      ['b', 1, 1, 1],
      ['c', 2, 2, 1],
      ['d', 3, 2, 0],
      ['e', 1, 1, 0],
      ['f', 0, 0, 0],
    ])
  })

  it('places a #live by what it is drawn under alone — never by the trade it is a moment of', () => {
    expect(drawn([card('t'), card('n'), card('l', 't', 't')]).map(([id, depth]) => [id, depth])).toEqual([['t', 0], ['l', 1], ['n', 0]])
    // A #live put back without its place (a restore's degraded case) stands on its own, though it is still of its trade.
    expect(drawn([card('t'), card('l', null, 't')]).map(([id, depth]) => [id, depth])).toEqual([['t', 0], ['l', 0]])
  })

  it('draws a card whose parent is not in the list as a root, and draws every card once even when rows loop', () => {
    expect(drawn([card('x', 'gone')])).toEqual([['x', 0, 0, 0]])
    expect(drawn([card('p', 'q'), card('q', 'p')]).map(([id]) => id)).toEqual(['p', 'q'])
  })
})
