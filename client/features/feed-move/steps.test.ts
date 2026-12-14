import { describe, expect, it } from 'vitest'

import { stepsFrom } from './steps.ts'

/** **One row up, one row down** (FEED-MOVE-1, D-1185) — pure, by hand. Red-proof, this file alone: up and down swapped. */
const row = (id: string, depth = 0) => ({ card: { id }, depth })
const LIST = [row('a'), row('b'), row('b1', 1), row('b2', 2), row('c'), row('d')]

describe('stepsFrom', () => {
  it('is the gap past the next thread as it is drawn, with the two cards named as the day happened', () => {
    expect(stepsFrom(LIST, 'c', 'oldest')).toEqual({ up: { older_id: 'a', newer_id: 'b' }, down: { older_id: 'd', newer_id: null } })
    expect(stepsFrom(LIST, 'c', 'newest')).toEqual({ up: { older_id: 'b', newer_id: 'a' }, down: { older_id: null, newer_id: 'd' } })
  })

  it('a thread moves whole and is passed whole: never between a card and one drawn under it', () => {
    expect(stepsFrom(LIST, 'b', 'oldest')).toEqual({ up: { older_id: null, newer_id: 'a' }, down: { older_id: 'c', newer_id: 'd' } })
    expect(stepsFrom(LIST, 'a', 'oldest').down).toEqual({ older_id: 'b', newer_id: 'c' })
  })

  it('stops at the two ends of the list, and has none for a card alone or one drawn under another', () => {
    expect([stepsFrom(LIST, 'a', 'newest').up, stepsFrom(LIST, 'd', 'newest').down]).toEqual([null, null])
    expect(stepsFrom([row('a'), row('a1', 1)], 'a', 'oldest')).toEqual({ up: null, down: null })
    expect(stepsFrom(LIST, 'b1', 'oldest')).toEqual({ up: null, down: null })
    expect(stepsFrom(LIST, 'gone', 'oldest')).toEqual({ up: null, down: null })
  })
})
