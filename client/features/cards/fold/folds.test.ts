import { describe, expect, it } from 'vitest'

import { initialFolds, isFolded, setAllFolded, setFolded, shownOf } from './folds.ts'

/** The fold state of the day on screen (14c §5). Nothing here is stored, and since day 17 §5 nothing anywhere is. */
describe('the folds of the day on screen', () => {
  it('opens every card as the preference says', () => {
    expect(isFolded(initialFolds('open'), 'a')).toBe(false)
    expect(isFolded(initialFolds('folded'), 'a')).toBe(true)
  })

  it('folds one card and leaves the others', () => {
    const folds = setFolded(initialFolds('open'), 'a', true)
    expect(isFolded(folds, 'a')).toBe(true)
    expect(isFolded(folds, 'b')).toBe(false)
  })

  it('unfolds that card again, back to where it started', () => {
    const folds = setFolded(setFolded(initialFolds('open'), 'a', true), 'a', false)
    expect(isFolded(folds, 'a')).toBe(false)
    expect(folds.flipped.size).toBe(0)
  })

  it('changes nothing when a card is asked for the state it is already in', () => {
    const folds = setFolded(initialFolds('folded'), 'a', true)
    expect(isFolded(folds, 'a')).toBe(true)
    expect(folds.flipped.size).toBe(0)
  })

  it('lets fold all and unfold all override every earlier press', () => {
    const pressed = setFolded(setFolded(initialFolds('open'), 'a', true), 'b', true)
    expect(['a', 'b', 'c'].map((id) => isFolded(setAllFolded('open'), id))).toEqual([false, false, false])
    expect(['a', 'b', 'c'].map((id) => isFolded(setAllFolded('folded'), id))).toEqual([true, true, true])
    expect(isFolded(pressed, 'a'), 'the earlier state is untouched').toBe(true)
  })

  it('folds a card that arrives after fold all', () => {
    expect(isFolded(setAllFolded('folded'), 'loaded-later')).toBe(true)
  })

  it('never mutates the state it was given', () => {
    const before = initialFolds('open')
    setFolded(before, 'a', true)
    expect(before.flipped.size).toBe(0)
  })
})

/**
 * «فشرده» (UX-11 item 15, D-1064): every card one row, and one pressed opens whole — closed again, it is a row again,
 * never the folded card's header and summary. Red-proof, this file alone: `shownOf` answering `folded` for a pressed
 * card in compact (the second case red); `setFolded` comparing with `base === 'folded'` (the third red).
 */
describe('compact, the third density', () => {
  it('shows every card as one row, a card loaded later too, and counts as folded for the list', () => {
    const compact = setAllFolded('compact')
    expect(['a', 'loaded-later'].map((id) => shownOf(compact, id))).toEqual(['compact', 'compact'])
    expect(isFolded(compact, 'a')).toBe(true)
  })

  it('opens one pressed card whole and leaves the others rows', () => {
    const folds = setFolded(setAllFolded('compact'), 'a', false)
    expect(shownOf(folds, 'a')).toBe('open')
    expect(shownOf(folds, 'b')).toBe('compact')
  })

  it('closes that card back to a row, never to the folded summary', () => {
    const folds = setFolded(setFolded(setAllFolded('compact'), 'a', false), 'a', true)
    expect(shownOf(folds, 'a')).toBe('compact')
    expect(folds.flipped.size).toBe(0)
  })

  it('in the other two densities, a pressed card is the other of open and folded — as before', () => {
    expect(shownOf(setFolded(setAllFolded('open'), 'a', true), 'a')).toBe('folded')
    expect(shownOf(setFolded(setAllFolded('folded'), 'a', false), 'a')).toBe('open')
  })

  it('leaves compact for fold all or unfold all, whatever was pressed in it', () => {
    const pressed = setFolded(setAllFolded('compact'), 'a', false)
    expect(shownOf(setAllFolded('folded'), 'a')).toBe('folded')
    expect(shownOf(setAllFolded('open'), 'a')).toBe('open')
    expect(shownOf(pressed, 'a'), 'the earlier state is untouched').toBe('open')
  })
})
