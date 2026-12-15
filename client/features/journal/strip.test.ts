import { describe, expect, it } from 'vitest'

import { opensWeek, STRIP_COLUMNS } from './strip.ts'

/**
 * **A Monday's wider gap on the month strip** (UX-14 item 1, his ruling of 2026-12-07, Q1 = A; D-1198): before every
 * Monday of the month, but never at the start of one of the strip's two rows of sixteen. August 2026: the 1st is a
 * Saturday, so its Mondays are the 3rd, 10th, 17th, 24th and 31st — the 17th is the first cell of the second row.
 */
const AUGUST_2026 = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const
const weekdayOfAugust = (index: number): string => AUGUST_2026[index % 7] ?? ''

describe('opensWeek', () => {
  it('marks every Monday of the month but the one that begins a row', () => {
    const marked = Array.from({ length: 31 }, (_, index) => index).filter((index) => opensWeek(weekdayOfAugust(index), index))
    expect(marked.map((index) => index + 1)).toEqual([3, 10, 24, 31])
  })

  it('never marks a Monday at the start of either row', () => {
    expect(opensWeek('monday', 0)).toBe(false)
    expect(opensWeek('monday', STRIP_COLUMNS)).toBe(false)
    expect(opensWeek('monday', STRIP_COLUMNS - 1)).toBe(true)
    expect(opensWeek('monday', STRIP_COLUMNS + 1)).toBe(true)
  })

  it('marks no other day of the week', () => {
    for (const weekday of AUGUST_2026.filter((one) => one !== 'monday')) expect(opensWeek(weekday, 5), weekday).toBe(false)
  })
})
