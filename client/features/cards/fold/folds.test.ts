import { describe, expect, it } from 'vitest'

import { initialFolds, isFolded, setAllFolded, setFolded } from './folds.ts'

/** The fold state of the day on screen (14c §5). Nothing here is stored; see `foldPreference.test.ts` for what is. */
describe('the folds of the day on screen', () => {
  it('opens every card as the preference says', () => {
    expect(isFolded(initialFolds(false), 'a')).toBe(false)
    expect(isFolded(initialFolds(true), 'a')).toBe(true)
  })

  it('folds one card and leaves the others', () => {
    const folds = setFolded(initialFolds(false), 'a', true)
    expect(isFolded(folds, 'a')).toBe(true)
    expect(isFolded(folds, 'b')).toBe(false)
  })

  it('unfolds that card again, back to where it started', () => {
    const folds = setFolded(setFolded(initialFolds(false), 'a', true), 'a', false)
    expect(isFolded(folds, 'a')).toBe(false)
    expect(folds.flipped.size).toBe(0)
  })

  it('changes nothing when a card is asked for the state it is already in', () => {
    const folds = setFolded(initialFolds(true), 'a', true)
    expect(isFolded(folds, 'a')).toBe(true)
    expect(folds.flipped.size).toBe(0)
  })

  it('lets fold all and unfold all override every earlier press', () => {
    const pressed = setFolded(setFolded(initialFolds(false), 'a', true), 'b', true)
    expect(['a', 'b', 'c'].map((id) => isFolded(setAllFolded(false), id))).toEqual([false, false, false])
    expect(['a', 'b', 'c'].map((id) => isFolded(setAllFolded(true), id))).toEqual([true, true, true])
    expect(isFolded(pressed, 'a'), 'the earlier state is untouched').toBe(true)
  })

  it('folds a card that arrives after fold all', () => {
    expect(isFolded(setAllFolded(true), 'loaded-later')).toBe(true)
  })

  it('never mutates the state it was given', () => {
    const before = initialFolds(false)
    setFolded(before, 'a', true)
    expect(before.flipped.size).toBe(0)
  })
})
