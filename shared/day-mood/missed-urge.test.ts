import { describe, expect, it } from 'vitest'

import { missedUrgeOpen } from './missed-urge.ts'

/**
 * The 60-minute hook's edges (GREEN-3 B, D-685). Red-proofs against this file alone: `<=` for `<` (60 asks); the
 * zero-minute switch left out; a future mark taken as open.
 */
const MISSED = '2026-10-21T07:05:00.000Z'
const after = (minutes: number): Date => new Date(Date.parse(MISSED) + minutes * 60_000)

describe('the missed-setup urge window', () => {
  it.each([
    [0, true],
    [59, true],
    [60, false],
    [61, false],
  ])('at %i minutes after the mark is open: %s', (minutes, open) => {
    expect(missedUrgeOpen(MISSED, after(minutes), 60)).toBe(open)
  })

  it('closes a second before the hour is not yet up, and at the hour exactly', () => {
    expect(missedUrgeOpen(MISSED, new Date(Date.parse(MISSED) + 3_599_999), 60)).toBe(true)
    expect(missedUrgeOpen(MISSED, new Date(Date.parse(MISSED) + 3_600_000), 60)).toBe(false)
  })

  it('follows his setting', () => {
    expect(missedUrgeOpen(MISSED, after(30), 30)).toBe(false)
    expect(missedUrgeOpen(MISSED, after(29), 30)).toBe(true)
  })

  it('is off at zero minutes, with no mark, and for a mark not yet made', () => {
    expect(missedUrgeOpen(MISSED, after(0), 0)).toBe(false)
    expect(missedUrgeOpen(null, after(1), 60)).toBe(false)
    expect(missedUrgeOpen(MISSED, after(-1), 60)).toBe(false)
  })
})
