import { describe, expect, it } from 'vitest'

import { prepOpensMorning } from './morning.ts'

describe('the prep card opens the morning check (R3)', () => {
  it('from the card until 10:29 broker, and not from 10:30 — nor on a day with no prep card', () => {
    expect(prepOpensMorning(9 * 60 + 31, true)).toBe(true)
    expect(prepOpensMorning(10 * 60 + 29, true)).toBe(true)
    expect(prepOpensMorning(10 * 60 + 30, true)).toBe(false)
    expect(prepOpensMorning(9 * 60 + 31, false)).toBe(false)
  })
})
