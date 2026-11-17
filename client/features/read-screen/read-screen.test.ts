import { describe, expect, it } from 'vitest'

import { markRange } from './selection.ts'
import { walkOrder, walkStep } from './walk.ts'

/**
 * **The read screen's two rules that are not a render** (READ-1) — no jsdom layer exists (D-034), so the walk and the
 * selection's core are pure and held here. Red-proofs, each against this file alone: the walk read flat, in the day's
 * order (the children-after-their-parent case red); the emoji widening dropped (its case red).
 */
const card = (id: string, attached_to_card_id: string | null = null) => ({ id, attached_to_card_id })

describe('the walk — ruling (c): a card, then the cards drawn under it, each on its own screen', () => {
  // The day's order: 09:00 trade, 09:30 note, 10:10 its #live, 10:40 a note under that #live, 11:00 a result.
  const day = [card('trade'), card('note'), card('live', 'trade'), card('deeper', 'live'), card('result')]

  it('visits the children right after their parent, depth-first, then goes on with the day', () => {
    expect(walkOrder(day, 'oldest')).toEqual(['trade', 'live', 'deeper', 'note', 'result'])
  })

  it('walks the list as drawn newest first — the threads turned, each still its parent, then its own (UX-10A item 2)', () => {
    expect(walkOrder(day, 'newest')).toEqual(['result', 'note', 'trade', 'live', 'deeper'])
  })

  it('steps one card either way, and nowhere past either end', () => {
    const order = walkOrder(day, 'oldest')
    expect(walkStep(order, 'trade', 1)).toBe('live')
    expect(walkStep(order, 'deeper', 1)).toBe('note')
    expect(walkStep(order, 'note', -1)).toBe('deeper')
    expect([walkStep(order, 'trade', -1), walkStep(order, 'result', 1), walkStep(order, 'gone', 1)]).toEqual([null, null, null])
  })
})

describe('markRange — a selection as a run of the text', () => {
  const text = 'مارکت یک کف 👍 بالاتر'

  it('puts a backwards selection right and keeps it inside the text', () => {
    expect(markRange(text, 8, 3)).toEqual({ start: 3, end: 8 })
    expect(markRange(text, -4, 400)).toEqual({ start: 0, end: text.length })
  })

  it('widens an end that falls inside an emoji, so no mark cuts one in two', () => {
    const emoji = text.indexOf('👍')
    expect(markRange(text, emoji + 1, emoji + 1 + 1)).toEqual({ start: emoji, end: emoji + 2 })
  })

  it('is nothing for an empty selection', () => {
    expect(markRange(text, 4, 4)).toBeNull()
  })
})
