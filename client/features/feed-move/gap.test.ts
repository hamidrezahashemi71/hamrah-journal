import { describe, expect, it } from 'vitest'

import { EDGE_PX, edgeAt, gapAt, type Edge } from './gap.ts'

/**
 * **The gap a dragged card lands in** (FEED-MOVE-1, D-1184) — pure, by hand. Red-proofs, each against this file alone: the edge
 * not asked; the neighbours not turned newest first; a gap inside a thread; the card's own gap taken.
 */
const row = (id: string, depth = 0) => ({ card: { id }, depth })
/** The list as drawn: `a`, then `b` with two cards under it, then `c`, then `d`. */
const LIST = [row('a'), row('b'), row('b1', 1), row('b2', 2), row('c'), row('d')]
const oldest = (cardId: string, edge: Edge, movedId = 'x') => gapAt(LIST, cardId, edge, movedId, 'oldest')

describe('edgeAt — which part of a row he is over', () => {
  it('is the 8 px at either end, and the card everywhere else', () => {
    const box = { top: 100, height: 43 } // the shortest row there is: «فشرده»
    expect(EDGE_PX).toBe(8)
    expect([100, 107.9, 108, 120, 134.9, 135, 143].map((y) => edgeAt(y, box))).toEqual(['top', 'top', 'middle', 'middle', 'middle', 'bottom', 'bottom'])
  })
})

describe('gapAt', () => {
  it('is the same gap from either side of it, and the line is drawn once, on the lower row', () => {
    const between = { older_id: 'c', newer_id: 'd', line: { cardId: 'd', place: 'between' } }
    expect(oldest('c', 'bottom')).toEqual(between)
    expect(oldest('d', 'top')).toEqual(between)
  })

  it('names the two cards as the day happened, whichever way the list is turned', () => {
    expect(gapAt(LIST, 'c', 'bottom', 'x', 'newest')).toEqual({ older_id: 'd', newer_id: 'c', line: { cardId: 'd', place: 'between' } })
  })

  it('a thread is passed whole: its neighbours are its own card, never one drawn under it', () => {
    expect(oldest('b2', 'bottom')).toEqual({ older_id: 'b', newer_id: 'c', line: { cardId: 'c', place: 'between' } })
    expect(oldest('a', 'bottom')).toEqual({ older_id: 'a', newer_id: 'b', line: { cardId: 'b', place: 'between' } })
  })

  it('there is none inside a thread, and none over the middle of a card', () => {
    expect([oldest('b', 'bottom'), oldest('b1', 'top'), oldest('b1', 'bottom'), oldest('b2', 'top')]).toEqual([null, null, null, null])
    expect(oldest('c', 'middle')).toBeNull()
  })

  it('has both ends of the list, the line inside its first and its last row', () => {
    expect(oldest('a', 'top')).toEqual({ older_id: null, newer_id: 'a', line: { cardId: 'a', place: 'first' } })
    expect(oldest('d', 'bottom')).toEqual({ older_id: 'd', newer_id: null, line: { cardId: 'd', place: 'last' } })
    expect(gapAt(LIST, 'a', 'top', 'x', 'newest')).toEqual({ older_id: 'a', newer_id: null, line: { cardId: 'a', place: 'first' } })
    const nestedLast = [row('a'), row('a1', 1)]
    expect(gapAt(nestedLast, 'a1', 'bottom', 'x', 'oldest')).toEqual({ older_id: 'a', newer_id: null, line: { cardId: 'a1', place: 'last' } })
  })

  it('beside the card itself is its own place: on either side of it, and of everything drawn under it', () => {
    expect([oldest('a', 'bottom', 'b'), oldest('b', 'top', 'b'), oldest('b2', 'bottom', 'b'), oldest('c', 'top', 'b')]).toEqual(['own', 'own', 'own', 'own'])
    expect([oldest('d', 'bottom', 'd'), oldest('a', 'top', 'a')]).toEqual(['own', 'own'])
    expect(oldest('c', 'bottom', 'b')).not.toBe('own')
  })
})
