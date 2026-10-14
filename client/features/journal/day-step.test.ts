import { describe, expect, it } from 'vitest'

import { dayStepOf } from '../cards/keymap.ts'
import { shiftDay } from './month.ts'
import { swipeStepOf } from './useDaySwipe.ts'

/**
 * **← / → and a swipe move one day** (WRAP-1 item 7; the owner's ruling in 5L-D's plan: they follow the day tabs as
 * they lie on screen). In English the tabs run left to right, so → is the newer day; in Farsi they run right to
 * left, so ← is — the way the tab strip's own arrows already move.
 */
describe('the keys', () => {
  it.each([
    ['ArrowRight', 'ltr', 1],
    ['ArrowLeft', 'ltr', -1],
    ['ArrowLeft', 'rtl', 1],
    ['ArrowRight', 'rtl', -1],
    ['ArrowUp', 'ltr', null],
    ['n', 'rtl', null],
  ] as const)('%s in %s → %s', (key, direction, step) => {
    expect(dayStepOf(key, direction)).toBe(step)
  })
})

describe('the swipe', () => {
  it('drags the strip: pulling the content left brings in the day to its right', () => {
    expect(swipeStepOf(-80, 10, 'ltr')).toBe(1)
    expect(swipeStepOf(80, 10, 'ltr')).toBe(-1)
    expect(swipeStepOf(-80, 10, 'rtl')).toBe(-1)
    expect(swipeStepOf(80, 10, 'rtl')).toBe(1)
  })

  it('needs 60 px, and more than twice as far across as down', () => {
    expect(swipeStepOf(-59, 0, 'ltr')).toBeNull()
    expect(swipeStepOf(-60, 0, 'ltr')).toBe(1)
    expect(swipeStepOf(-100, 50, 'ltr')).toBeNull()
    expect(swipeStepOf(-101, 50, 'ltr')).toBe(1)
  })
})

describe('one calendar day on', () => {
  it.each([
    ['2026-10-14', 1, '2026-10-15'],
    ['2026-10-31', 1, '2026-11-01'],
    ['2026-11-01', -1, '2026-10-31'],
    ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-01', -1, '2026-02-28'],
  ])('%s %+d → %s', (day, delta, next) => {
    expect(shiftDay(day, delta)).toBe(next)
  })
})
