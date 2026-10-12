import { describe, expect, it } from 'vitest'

import { IsoInstantSchema } from '../../shared/schemas/primitives.ts'
import { occurredAtOn } from './occurred-at-on.ts'

/** Red-proof, against this file alone: returning the source's own date instead of the day turned six cases red. */
describe('occurredAtOn', () => {
  it('puts the source’s clock time on the target day, offset and all', () => {
    expect(occurredAtOn('2026-10-14', '2026-10-12T23:30:00+03:30')).toBe('2026-10-14T23:30:00+03:30')
  })

  it('leaves a same-day copy’s instant exactly as it was', () => {
    expect(occurredAtOn('2026-10-12', '2026-10-12T09:41:07+03:30')).toBe('2026-10-12T09:41:07+03:30')
  })

  /** Rule 3's window: between midnight and 03:30 Tehran the UTC date is yesterday's. The date written is the day's. */
  it('keeps a card written at 00:30 +03:30 on the day it is pasted to', () => {
    const pasted = occurredAtOn('2026-10-14', '2026-10-12T00:30:00+03:30')
    expect(pasted).toBe('2026-10-14T00:30:00+03:30')
    expect(pasted.slice(0, 10)).toBe('2026-10-14')
  })

  it.each([
    ['2026-03-01T08:15:00+04:30', '2026-10-14T08:15:00+04:30'],
    ['2026-03-01T08:15:00-05:00', '2026-10-14T08:15:00-05:00'],
    ['2026-03-01T08:15:00Z', '2026-10-14T08:15:00Z'],
    ['2026-03-01T08:15:00.250+03:30', '2026-10-14T08:15:00.250+03:30'],
  ])('carries the offset the source was written with: %s', (source, expected) => {
    const pasted = occurredAtOn('2026-10-14', source)
    expect(pasted).toBe(expected)
    expect(IsoInstantSchema.safeParse(pasted).success).toBe(true)
  })

  it.each([
    ['2026-10-14', '2026-10-12'],
    ['2026-10-14', 'yesterday'],
    ['14 Oct', '2026-10-12T23:30:00+03:30'],
    ['2026-10-14T00:00:00+03:30', '2026-10-12T23:30:00+03:30'],
  ])('refuses %j with %j rather than compose a string that is not an instant', (day, source) => {
    expect(() => occurredAtOn(day, source)).toThrow(/expected a day and an ISO instant/)
  })
})
