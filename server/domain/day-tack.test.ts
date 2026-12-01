import { describe, expect, it } from 'vitest'

import { tackPlacesAfter, tackPlacesOnRestore, type HeldPlace } from './day-tack.ts'

/**
 * Where a tack goes (DAY-PIN-1, D-1117), with no database. Red-proofs, each against this file alone: a lone holder of 2 left
 * where it is (the new one first); both held and taken all the same; the two named in the order they were read; a card already
 * tacked moved to the other place; a hidden holder let go while a place is free, or never, or both of two; let go after the
 * renumbering; a restore that ignores its own free place, one that renumbers once the hidden one there gave way.
 */
const one: HeldPlace = { id: 'one', place: 1, shown: true }
const two: HeldPlace = { id: 'two', place: 2, shown: true }
const hidden = (held: HeldPlace): HeldPlace => ({ ...held, shown: false })
const gone = ({ id }: HeldPlace) => ({ id, place: null })

describe('a tack', () => {
  it('is the day’s first while none is held, and its second under one', () => {
    expect(tackPlacesAfter([], 'new')).toEqual({ refused: null, place: 1, moves: [] })
    expect(tackPlacesAfter([one], 'new')).toEqual({ refused: null, place: 2, moves: [] })
  })

  it('goes after a lone holder of 2, which steps up to 1 first — tack order, whoever left', () => {
    expect(tackPlacesAfter([two], 'new')).toEqual({ refused: null, place: 2, moves: [{ id: 'two', place: 1 }] })
  })

  it('is refused while two others hold both, naming them in their order however they were read', () => {
    expect(tackPlacesAfter([one, two], 'new')).toEqual({ refused: [one, two] })
    expect(tackPlacesAfter([two, one], 'new')).toEqual({ refused: [one, two] })
  })

  it('of a card already tacked is its own place, and nothing moves', () => {
    expect(tackPlacesAfter([one, two], 'two')).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesAfter([two], 'two')).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesAfter([hidden(one), two], 'two')).toEqual({ refused: null, place: 2, moves: [] })
  })

  it('beside a holder no page shows keeps it while a place is free — and lets one go, first, when both are held', () => {
    expect(tackPlacesAfter([hidden(one)], 'new')).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesAfter([hidden(two)], 'new')).toEqual({ refused: null, place: 2, moves: [{ id: 'two', place: 1 }] })
    expect(tackPlacesAfter([one, hidden(two)], 'new')).toEqual({ refused: null, place: 2, moves: [gone(two)] })
    expect(tackPlacesAfter([hidden(one), two], 'new')).toEqual({ refused: null, place: 2, moves: [gone(one), { id: 'two', place: 1 }] })
    // Two hidden: one is enough — the other keeps its place, and comes back with the trade.
    expect(tackPlacesAfter([hidden(one), hidden(two)], 'new')).toEqual({ refused: null, place: 2, moves: [gone(two)] })
  })
})

describe('a card back from the bin', () => {
  it('stands at its own place while it is free, and moves nobody — a hidden holder of the other neither', () => {
    expect(tackPlacesOnRestore([], 'back', 2)).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesOnRestore([two], 'back', 1)).toEqual({ refused: null, place: 1, moves: [] })
    expect(tackPlacesOnRestore([one], 'back', 2)).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesOnRestore([hidden(one)], 'back', 2)).toEqual({ refused: null, place: 2, moves: [] })
  })

  it('is tacked afresh when its place was taken while one is free — by a hidden holder too, which keeps it', () => {
    expect(tackPlacesOnRestore([one], 'back', 1)).toEqual({ refused: null, place: 2, moves: [] })
    expect(tackPlacesOnRestore([two], 'back', 2)).toEqual({ refused: null, place: 2, moves: [{ id: 'two', place: 1 }] })
    expect(tackPlacesOnRestore([hidden(one)], 'back', 1)).toEqual({ refused: null, place: 2, moves: [] })
  })

  it('takes its own place from a hidden holder when both are held, and moves nobody else', () => {
    expect(tackPlacesOnRestore([hidden(one), two], 'back', 1)).toEqual({ refused: null, place: 1, moves: [gone(one)] })
    expect(tackPlacesOnRestore([one, hidden(two)], 'back', 2)).toEqual({ refused: null, place: 2, moves: [gone(two)] })
    expect(tackPlacesOnRestore([hidden(one), hidden(two)], 'back', 1)).toEqual({ refused: null, place: 1, moves: [gone(one)] })
    expect(tackPlacesOnRestore([hidden(one), hidden(two)], 'back', 2)).toEqual({ refused: null, place: 2, moves: [gone(two)] })
  })

  it('whose own place a card he can see took: the hidden one gives way, then as a tack', () => {
    expect(tackPlacesOnRestore([one, hidden(two)], 'back', 1)).toEqual({ refused: null, place: 2, moves: [gone(two)] })
    expect(tackPlacesOnRestore([hidden(one), two], 'back', 2)).toEqual({ refused: null, place: 2, moves: [gone(one), { id: 'two', place: 1 }] })
  })

  it('is refused only when two others he can see hold both', () => {
    expect(tackPlacesOnRestore([one, two], 'back', 1)).toEqual({ refused: [one, two] })
    expect(tackPlacesOnRestore([one, two], 'back', 2)).toEqual({ refused: [one, two] })
  })
})
