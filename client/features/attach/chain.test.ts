import { describe, expect, it } from 'vitest'

import { chainOf } from './chain.ts'

/** **The ids from a card up through what it is drawn under** — itself first; a missing parent ends it; a loop cannot hang it. */
describe('chainOf', () => {
  it('walks up to the root, itself first', () => {
    const cards = [{ id: 'a', attached_to_card_id: null }, { id: 'b', attached_to_card_id: 'a' }, { id: 'c', attached_to_card_id: 'b' }]
    expect(chainOf(cards, 'c')).toEqual(['c', 'b', 'a'])
    expect(chainOf(cards, 'a')).toEqual(['a'])
  })

  it('stops at a parent the day does not hold, and once round a loop', () => {
    expect(chainOf([{ id: 'x', attached_to_card_id: 'elsewhere' }], 'x')).toEqual(['x', 'elsewhere'])
    expect(chainOf([{ id: 'p', attached_to_card_id: 'q' }, { id: 'q', attached_to_card_id: 'p' }], 'p')).toEqual(['p', 'q'])
  })
})
