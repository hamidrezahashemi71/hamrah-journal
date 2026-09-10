import { describe, expect, it } from 'vitest'

import { clockTime } from './time.ts'

describe('clockTime', () => {
  it.each([
    { at: '2026-09-09T23:30:00+03:30', shown: '23:30' },
    { at: '2026-09-10T00:05:00+03:30', shown: '00:05' },
    { at: '2026-09-09T09:00:00+03:30', shown: '09:00' },
    { at: '2026-09-09T20:00:00Z', shown: '20:00' },
    { at: '2026-09-09T16:00:00-04:00', shown: '16:00' },
    { at: '2026-09-09T23:30:00.250+03:30', shown: '23:30' },
  ])('shows $at as $shown', ({ at, shown }) => {
    expect(clockTime(at)).toBe(shown)
  })

  /**
   * The whole reason this does not go through `Date`. These two strings are the SAME instant,
   * but they record two different local moments — and a journal shows the one that was written,
   * not the one the reader's machine would convert it to.
   */
  it('shows the moment as written, not as the reader’s timezone would convert it', () => {
    const tehran = '2026-09-09T23:30:00+03:30'
    const utc = '2026-09-09T20:00:00+00:00'

    expect(Date.parse(tehran)).toBe(Date.parse(utc)) // the same instant
    expect(clockTime(tehran)).toBe('23:30')
    expect(clockTime(utc)).toBe('20:00')
  })

  it('degrades to a placeholder rather than throwing on something malformed', () => {
    expect(clockTime('nonsense')).toBe('--:--')
    expect(clockTime('')).toBe('--:--')
  })
})
