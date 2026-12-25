import { describe, expect, it } from 'vitest'

import { arrowFrom, monthOpening, weeksOf, windowOf } from './range.ts'

/**
 * **The map's window** (HEATMAP-1, D-1233). Red-proofs, against this file alone after a green no-op: a window of seven
 * months; weeks from Sunday; a day outside the window drawn; the right arrow later in Farsi; an arrow past the edge.
 */
describe('the window', () => {
  it('is six whole months ending at the month named, across a year', () => {
    expect(windowOf('2026-12')).toEqual({ from: '2026-07-01', to: '2026-12-31' })
    expect(windowOf('2027-02')).toEqual({ from: '2026-09-01', to: '2027-02-28' })
  })

  it('draws every day of it once, in weeks from Monday, and nothing outside it', () => {
    const range = windowOf('2026-12') // 1 July 2026 is a Wednesday, 31 December a Thursday
    const weeks = weeksOf(range)
    expect(weeks[0]).toEqual([null, null, '2026-07-01', '2026-07-02', '2026-07-03', '2026-07-04', '2026-07-05'])
    expect(weeks.at(-1)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null, null])
    const days = weeks.flat().filter((day) => day !== null)
    expect(days).toHaveLength(184)
    expect(new Set(days).size).toBe(184)
  })

  it('names a column for the month whose first day is in it', () => {
    expect(weeksOf(windowOf('2026-12')).map(monthOpening).filter((day) => day !== null)).toEqual(['2026-07-01', '2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01', '2026-12-01'])
  })
})

describe('an arrow', () => {
  const range = windowOf('2026-12')
  const from = (day: string, dir: 'ltr' | 'rtl') => ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].map((key) => arrowFrom(day, key, dir, range))

  it('goes as the grid lies on screen: a day up or down, a week left or right, mirrored in Farsi', () => {
    expect(from('2026-11-18', 'ltr')).toEqual(['2026-11-17', '2026-11-19', '2026-11-11', '2026-11-25'])
    expect(from('2026-11-18', 'rtl')).toEqual(['2026-11-17', '2026-11-19', '2026-11-25', '2026-11-11'])
  })

  it('stays at the window’s edge, and another key is not its own', () => {
    expect(arrowFrom('2026-12-31', 'ArrowDown', 'ltr', range)).toBe('2026-12-31')
    expect(arrowFrom('2026-07-03', 'ArrowLeft', 'ltr', range)).toBe('2026-07-03')
    expect(arrowFrom('2026-11-18', 'Enter', 'ltr', range)).toBeNull()
  })
})
