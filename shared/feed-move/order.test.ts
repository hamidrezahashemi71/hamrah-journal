import { describe, expect, it } from 'vitest'

import { compareCards } from '../card-order.ts'
import { feedThreads, inFeedOrder, listInstant, listKey, ownKey, type FeedCard } from './order.ts'

/**
 * **The order his day is read in** (FEED-MOVE-1, D-1180) — by hand. Red-proofs, each against this file alone: the place ignored
 * in `feedKey`; the index left out of the comparison; `listKey` reading the card's own key only;
 * `listInstant` answering the place's own instant, or the place of a card moved up the day.
 */
const DAY = '2026-11-30'
const card = (id: string, time: string, sort: number, more: Partial<FeedCard> = {}): FeedCard =>
  ({ id, occurred_at: `${DAY}T${time}:00+03:30`, sort_index: sort, moved_to_at: null, moved_to_index: null, attached_to_card_id: null, ...more })
/** He put `one` beside `neighbour`: at its instant, at `index`. */
const beside = (one: FeedCard, neighbour: FeedCard, index: number): FeedCard => ({ ...one, moved_to_at: new Date(Date.parse(neighbour.occurred_at)).toISOString(), moved_to_index: index })
const ids = (cards: readonly FeedCard[], order: 'oldest' | 'newest' = 'oldest') => feedThreads(cards, order).map(({ card: one }) => one.id)

describe('the order his day is read in', () => {
  // His own day: two plans at 13:16, the analysis he wrote before them timed 13:20, a note under the analysis.
  const buy = card('buy', '13:16', 4)
  const sell = card('sell', '13:16', 5)
  const analysis = card('analysis', '13:20', 6)
  const under = card('under', '13:25', 7, { attached_to_card_id: 'analysis' })
  const result = card('result', '13:14', 8)

  it('is the day’s own order while he has moved nothing — tie, instant and all, whatever order it is handed in', () => {
    const zoned = { ...card('zoned', '13:15', 9), occurred_at: `${DAY}T10:45:00+01:00` } // 09:45Z: between the result and the plans
    const day = [sell, under, zoned, result, analysis, buy]
    expect(inFeedOrder(day)).toEqual(day.toSorted(compareCards))
    expect(ids(day)).toEqual(['result', 'zoned', 'buy', 'sell', 'analysis', 'under'])
  })

  it('puts a moved card where he put it — between two of one minute too — and its children go with it, either way round', () => {
    expect(ids([result, buy, sell, beside(analysis, buy, 4.5), under])).toEqual(['result', 'buy', 'analysis', 'under', 'sell'])
    const before = [result, buy, sell, beside(analysis, buy, 3.5), under]
    expect(ids(before)).toEqual(['result', 'analysis', 'under', 'buy', 'sell'])
    expect(ids(before, 'newest')).toEqual(['sell', 'buy', 'analysis', 'under', 'result'])
  })

  it('orders the cards under one card by their places as well', () => {
    const [first, second] = [card('one', '13:30', 1, { attached_to_card_id: 'buy' }), card('two', '13:40', 2, { attached_to_card_id: 'buy' })]
    expect(ids([buy, first, beside(second, first, 0.5)])).toEqual(['buy', 'two', 'one'])
  })
})

describe('listKey — where the list draws a card', () => {
  const root = card('root', '10:00', 1)
  const child = card('child', '10:30', 2, { attached_to_card_id: 'root' })
  const deeper = card('deeper', '10:40', 3, { attached_to_card_id: 'child' })
  const anchor = card('anchor', '12:00', 4)

  it('is its own key while it and what it hangs from stand in their own times', () => {
    for (const one of [root, child, deeper, anchor]) expect(listKey(one, [root, child, deeper, anchor])).toEqual(ownKey(one))
  })

  it('is never before what it hangs from, at any depth', () => {
    const moved = beside(root, anchor, 4.5)
    const day = [moved, child, deeper, anchor]
    const place = { at: Date.parse(anchor.occurred_at), index: 4.5, id: 'root' }
    expect([listKey(child, day), listKey(deeper, day)]).toEqual([place, place])
  })

  it('counts no card that is not in the day — one in the bin, or filed on another — and ends on a loop', () => {
    expect(listKey(child, [child, anchor])).toEqual(ownKey(child))
    const loop = [card('a', '10:00', 1, { attached_to_card_id: 'b' }), card('b', '11:00', 2, { attached_to_card_id: 'a' })]
    expect(loop.map((one) => listKey(one, loop).id)).toEqual(['b', 'b'])
  })
})

describe('listInstant — what a card made under another opens at', () => {
  const noon = card('noon', '12:00', 3)

  it('is its own time, as it is written, while it is drawn there — or earlier: it still happened then', () => {
    const zulu = { ...card('z', '00:00', 1), occurred_at: `${DAY}T06:30:20.5Z` }
    expect(listInstant(zulu, [zulu, noon])).toBe(`${DAY}T06:30:20.5Z`)
    const later = beside(card('later', '14:00', 5), noon, 2.5)
    expect(listInstant(later, [later, noon])).toBe(later.occurred_at)
  })

  it('is the second after where it is drawn, when that is later than its own time — on this machine’s clock', () => {
    const moved = beside(card('own', '10:00', 1), noon, 3.5)
    const child = card('child', '10:05', 2, { attached_to_card_id: 'own' })
    for (const one of [moved, child]) {
      const opens = listInstant(one, [moved, child, noon])
      expect(Date.parse(opens)).toBe(Date.parse(noon.occurred_at) + 1000)
      expect(opens).toMatch(/[+-]\d\d:\d\d$/)
    }
    // Moved within its own minute, past a later-written card: its own time would tie there, and a new card's position could lose.
    const tied = beside(card('tied', '12:00', 2), noon, 3.5)
    expect(Date.parse(listInstant(tied, [tied, noon]))).toBe(Date.parse(noon.occurred_at) + 1000)
  })
})
