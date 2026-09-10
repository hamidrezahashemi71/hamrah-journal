import { describe, expect, it } from 'vitest'

import {
  dayNumber,
  daysInMonth,
  daysOfMonth,
  isMonth,
  monthLabel,
  monthOf,
  shiftMonth,
  shortDayLabel,
} from './month.ts'

describe('shiftMonth', () => {
  it.each([
    { from: '2026-09', delta: 1, to: '2026-10' },
    { from: '2026-09', delta: -1, to: '2026-08' },
    { from: '2026-12', delta: 1, to: '2027-01' },
    { from: '2026-01', delta: -1, to: '2025-12' },
    { from: '2026-09', delta: 0, to: '2026-09' },
    { from: '2026-09', delta: 12, to: '2027-09' },
    { from: '2026-09', delta: -12, to: '2025-09' },
    { from: '2026-03', delta: -14, to: '2025-01' },
  ])('$from shifted by $delta is $to', ({ from, delta, to }) => {
    expect(shiftMonth(from, delta)).toBe(to)
  })

  /**
   * The reason this does not go through `Date`. `new Date(2026, 0, 31)` plus one month is
   * 2026-02-31, which JavaScript rolls forward to 3 March — so a "next month" button built the
   * obvious way skips February entirely from any 31-day month.
   */
  it('never skips a month, whatever day the user was looking at', () => {
    const monthsFrom31st = ['2026-01', '2026-03', '2026-05', '2026-07', '2026-08', '2026-10']
    expect(monthsFrom31st.map((month) => shiftMonth(month, 1))).toEqual([
      '2026-02',
      '2026-04',
      '2026-06',
      '2026-08',
      '2026-09',
      '2026-11',
    ])
  })

  it('is reversible', () => {
    for (const month of ['2026-01', '2026-09', '2026-12', '2024-02']) {
      expect(shiftMonth(shiftMonth(month, 1), -1)).toBe(month)
      expect(shiftMonth(shiftMonth(month, -7), 7)).toBe(month)
    }
  })

  it('walks a whole year one month at a time and lands where it started', () => {
    let month = '2026-01'
    for (let step = 0; step < 12; step++) month = shiftMonth(month, 1)
    expect(month).toBe('2027-01')
  })
})

describe('daysInMonth', () => {
  it.each([
    { month: '2026-01', days: 31 },
    { month: '2026-02', days: 28 },
    { month: '2024-02', days: 29 }, // leap year
    { month: '2000-02', days: 29 }, // divisible by 400, so a leap year
    { month: '1900-02', days: 28 }, // divisible by 100 but not 400, so not one
    { month: '2026-04', days: 30 },
    { month: '2026-12', days: 31 },
  ])('$month has $days days', ({ month, days }) => {
    expect(daysInMonth(month)).toBe(days)
  })
})

describe('daysOfMonth', () => {
  it('lists every calendar day, first to last, with none skipped', () => {
    const days = daysOfMonth('2026-09')
    expect(days).toHaveLength(30)
    expect(days[0]).toBe('2026-09-01')
    expect(days.at(-1)).toBe('2026-09-30')
  })

  it('zero-pads, so every value satisfies the day CHECK constraint', () => {
    for (const day of daysOfMonth('2026-02')) {
      expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    }
  })

  it('gives February an extra day in a leap year', () => {
    expect(daysOfMonth('2024-02').at(-1)).toBe('2024-02-29')
    expect(daysOfMonth('2026-02').at(-1)).toBe('2026-02-28')
  })
})

describe('monthOf', () => {
  it('takes the month off a day', () => {
    expect(monthOf('2026-09-09')).toBe('2026-09')
    expect(monthOf('2026-01-01')).toBe('2026-01')
  })
})

describe('monthLabel', () => {
  it.each([
    { month: '2026-01', label: 'January 2026' },
    { month: '2026-09', label: 'September 2026' },
    { month: '2026-12', label: 'December 2026' },
  ])('$month reads as $label', ({ month, label }) => {
    expect(monthLabel(month)).toBe(label)
  })
})

describe('dayNumber', () => {
  it('is the number a tab shows, without a leading zero', () => {
    expect(dayNumber('2026-09-01')).toBe(1)
    expect(dayNumber('2026-09-09')).toBe(9)
    expect(dayNumber('2026-09-30')).toBe(30)
  })
})

describe('isMonth', () => {
  it.each(['2026-01', '2026-12', '1999-06'])('accepts %s', (value) => {
    expect(isMonth(value)).toBe(true)
  })

  it.each(['2026-00', '2026-13', '2026-1', '2026', '2026-09-09', '', 'nonsense'])(
    'rejects %p',
    (value) => {
      expect(isMonth(value)).toBe(false)
    },
  )
})

/**
 * The label a card row shows when its instant falls on a different date from the tab it is filed
 * under. It has to fit the 3.5rem time gutter, so it is the shortest form that stays unambiguous —
 * '10 Sep' rather than '09-10', which reads as a date either way round.
 */
describe('shortDayLabel', () => {
  it.each([
    { day: '2026-09-10', label: '10 Sep' },
    { day: '2026-09-01', label: '1 Sep' },
    { day: '2026-01-31', label: '31 Jan' },
    { day: '2026-12-25', label: '25 Dec' },
  ])('renders $day as $label', ({ day, label }) => {
    expect(shortDayLabel(day)).toBe(label)
  })

  /** Latin numerals whatever the ambient locale — the journal is bilingual (UX rule 5). */
  it('never leaves the day number padded or localised', () => {
    expect(shortDayLabel('2026-09-05')).toBe('5 Sep')
    expect(shortDayLabel('2026-09-05')).toMatch(/^\d{1,2} [A-Z][a-z]{2}$/)
  })

  it('degrades rather than throwing on something malformed', () => {
    expect(shortDayLabel('nonsense')).toBe('')
    expect(shortDayLabel('')).toBe('')
  })
})
