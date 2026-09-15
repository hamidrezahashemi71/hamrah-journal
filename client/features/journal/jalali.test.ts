import { describe, expect, it } from 'vitest'

import { jalaliDayLabel, jalaliMonthRange, jalaliOf } from './jalali.ts'

/**
 * **Written by hand before `jalali.ts` existed** (ARCHITECTURE.md §7: a fixture the implementation generates
 * only proves the implementation agrees with itself).
 *
 * The working, so each row can be checked without the code. Nowruz 1405 is 2026-03-21 and Nowruz 1404 is
 * 2025-03-21. Jalali months 1–6 have 31 days, 7–11 have 30, and Esfand has 29 — 30 in a leap year, and 1403 is
 * one (the 33-year cycle's 1399, 1403, 1408). So, counting days from Nowruz 1405 (day 0):
 *
 *   2026-09-01  day 164 → Shahrivar starts at 5 × 31 = 155 → day 9 of it  → 10 Shahrivar
 *   2026-09-15  day 178 → 178 − 155 = 23                                  → 24 Shahrivar (the brief's own example)
 *   2026-09-30  day 193 → Mehr starts at 6 × 31 = 186 → 193 − 186 = 7    → 8 Mehr
 *   2026-12-31  day 285 → Dey starts at 186 + 3 × 30 = 276 → 285 − 276 = 9 → 10 Dey
 *   2026-03-20  the day before Nowruz 1405, and 1404 is not leap          → 29 Esfand 1404
 *   2025-03-20  the day before Nowruz 1404, and 1403 is leap              → 30 Esfand 1403
 *   2026-03-01  Esfand 1404 starts at 186 + 5 × 30 = 336 days after 2025-03-21 = 2026-02-20 → 10 Esfand 1404
 */
describe('jalaliOf', () => {
  it.each([
    { day: '2026-03-21', year: 1405, month: 1, dayOfMonth: 1 },
    { day: '2026-09-01', year: 1405, month: 6, dayOfMonth: 10 },
    { day: '2026-09-15', year: 1405, month: 6, dayOfMonth: 24 },
    { day: '2026-09-30', year: 1405, month: 7, dayOfMonth: 8 },
    { day: '2026-12-31', year: 1405, month: 10, dayOfMonth: 10 },
    { day: '2026-03-20', year: 1404, month: 12, dayOfMonth: 29 },
    { day: '2025-03-21', year: 1404, month: 1, dayOfMonth: 1 },
    { day: '2025-03-20', year: 1403, month: 12, dayOfMonth: 30 },
    { day: '2026-03-01', year: 1404, month: 12, dayOfMonth: 10 },
  ])('$day is $dayOfMonth/$month/$year', ({ day, year, month, dayOfMonth }) => {
    expect(jalaliOf(day)).toEqual({ year, month, day: dayOfMonth })
  })

  it('refuses a value that is not a day, rather than inventing a date', () => {
    expect(() => jalaliOf('2026-09')).toThrow()
  })
})

describe('the labels — Persian month words, Latin digits (D-161)', () => {
  it('names one day', () => {
    expect(jalaliDayLabel('2026-09-15')).toBe('24 شهریور')
  })

  it('spans the two Jalali months a Gregorian month always crosses, with the year once', () => {
    expect(jalaliMonthRange('2026-09')).toBe('شهریور–مهر 1405')
    expect(jalaliMonthRange('2026-02')).toBe('بهمن–اسفند 1404')
  })

  it('names both years when the month crosses Nowruz', () => {
    expect(jalaliMonthRange('2026-03')).toBe('اسفند 1404–فروردین 1405')
  })
})
