import { describe, expect, it } from 'vitest'

import { medianOf, startTimeLine } from './start-time.ts'

/**
 * **The summary's start-time line** (D-957) — what it says, measured or not. Pure.
 *
 * Red-proofs, each a mutation of `start-time.ts` run against this file alone, each red: the median taken as the mean;
 * the upper middle of an even count; "never a gate" dropped from the measured line.
 */
describe('the start-time line', () => {
  it('the median of three idle starts, each start beside it', () => {
    expect(medianOf([1708, 1609, 1694])).toBe(1694)
    expect(startTimeLine({ ok: true, runsMs: [1708.4, 1609.2, 1694.6] })).toBe(
      '  start time   1695 ms              — median of 3 idle starts of server/main.ts (1708, 1609, 1695 ms); a measurement, never a gate',
    )
  })

  it('the lower middle of an even count; nothing at all is NaN', () => {
    expect(medianOf([4, 1, 3, 2])).toBe(2)
    expect(medianOf([])).toBeNaN()
  })

  it('not measured, and why', () => {
    expect(startTimeLine({ ok: false, reason: 'start 2 printed no banner within 60 s' })).toBe(
      '  start time   not measured         — start 2 printed no banner within 60 s (a measurement, never a gate)',
    )
  })
})
