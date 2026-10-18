import { describe, expect, it } from 'vitest'

import { isMuted } from './muted.ts'

/** «ساکت کردن امروز» on the screen (FIELD-1C, D-585): a line is muted only by a mute of its own broker day. */
describe('isMuted', () => {
  const line = { broker_day: '2026-10-18', rule: 'R13a', subject: '' }

  it('matches the rule, the subject and the broker day — all three', () => {
    expect(isMuted([line], line)).toBe(true)
    expect(isMuted([{ ...line, subject: 'POSITION:1' }], line)).toBe(false)
    expect(isMuted([{ ...line, rule: 'R13' }], line)).toBe(false)
  })

  it('does not draw a line of the broker day before as muted, though the local day is the same', () => {
    expect(isMuted([line], { ...line, broker_day: '2026-10-17' })).toBe(false)
    expect(isMuted([{ ...line, broker_day: '2026-10-17' }], line)).toBe(false)
  })
})
