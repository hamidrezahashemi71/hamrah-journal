import { describe, expect, it } from 'vitest'

import { maskClock } from './clockMask.ts'

/**
 * The thresholds form's three clock boxes (UX-3 item 1): the colon is the mask's, the digits are his. Whether the
 * result is a time of day is not asked here — `readClock` refuses `25:99` on save, with the sentence it always had.
 */
describe('maskClock', () => {
  it('puts the colon in by itself: every keystroke on the way to 23:55', () => {
    expect(['2', '23', '235', '2355'].map(maskClock)).toEqual(['2', '23', '23:5', '23:55'])
  })

  it('reads what the box already shows, a keystroke later', () => {
    expect(maskClock('23:5')).toBe('23:5')
    expect(maskClock('23:55')).toBe('23:55')
    expect(maskClock('00:00')).toBe('00:00')
  })

  it('takes the colon back out with the third digit, so a backspace never sticks on it', () => {
    expect(maskClock('23:')).toBe('23')
    expect(maskClock('23')).toBe('23')
    expect(maskClock('')).toBe('')
  })

  it('holds four digits and nothing else', () => {
    expect(maskClock('23555')).toBe('23:55')
    expect(maskClock('23:559')).toBe('23:55')
    expect(maskClock('2a3 5-5')).toBe('23:55')
    expect(maskClock('abc')).toBe('')
  })

  /** `9:00` was always a time this form took (`readClock`), so a colon he typed after one digit is honoured, not guessed. */
  it('pads the hour when he typed its colon himself', () => {
    expect(maskClock('9:00')).toBe('09:00')
    expect(maskClock('0:00')).toBe('00:00')
    expect(maskClock('9:')).toBe('09')
  })

  it('guesses nothing from the digits alone: 930 is not 09:30', () => {
    expect(maskClock('930')).toBe('93:0')
  })

  it('does not judge the time — that is the save’s, with its own sentence', () => {
    expect(maskClock('2599')).toBe('25:99')
    expect(maskClock('24:00')).toBe('24:00')
  })
})
