import { describe, expect, it } from 'vitest'

import { BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED } from '../../../shared/schemas/stats-expectancy.ts'
import { generator, meanInterval } from './bootstrap.ts'

/**
 * **The bootstrap interval** (STATS-1C A1, D-986): seeded, so the same journal gives the same interval; integer, so no
 * mean is a float. Red-proofs, each against this file alone: the seed moved by one; the resamples changed; the tails
 * taken at the wrong index.
 */
const LIST = [200, -100, -100, 150, -100, 300, -100, 0, -50, 120] // R hundredths; mean +0.32R

describe('meanInterval', () => {
  it('is the same interval on every read — pinned to the seed and the resample count the page states', () => {
    expect([BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED]).toEqual([10_000, 20_261_113])
    expect(meanInterval(LIST)).toEqual({ low: -50, high: 124 })
    expect(meanInterval(LIST)).toEqual(meanInterval(LIST))
    expect(meanInterval(LIST, BOOTSTRAP_RESAMPLES, BOOTSTRAP_SEED + 1)).not.toEqual(meanInterval(LIST))
    expect(meanInterval(LIST, 2_000)).not.toEqual(meanInterval(LIST))
  })

  it('takes the 2.5th and 97.5th percentiles at exactly k = B ÷ 40 and B − 1 − k', () => {
    // Wide values, so that every neighbouring resample sum differs once ÷ n: the sums at 249 / 250 / 251 give −798 /
    // −796 / −792, those at 9748 / 9749 / 9750 give 1235 / 1236 / 1237 — a tail read one place off is a different figure.
    expect(meanInterval([1370, -890, 2120, -530, 3010, -1770, 440, -2600, 950, 180])).toEqual({ low: -796, high: 1236 })
  })

  it('brackets the mean, and agrees with the textbook interval on a large symmetric sample', () => {
    const interval = meanInterval(LIST)
    expect(interval?.low).toBeLessThan(32)
    expect(interval?.high).toBeGreaterThan(32)
    // ±1.00R, 400 trades: the standard error is 0.05R, so a 95 % interval is about ±0.098R — ±10 hundredths.
    const symmetric = Array.from({ length: 400 }, (_, index) => (index % 2 === 0 ? 100 : -100))
    expect(meanInterval(symmetric)).toEqual({ low: -10, high: 10 })
  })

  it('is one point for a list that never varies, and none under two values', () => {
    expect(meanInterval([75, 75, 75, 75])).toEqual({ low: 75, high: 75 })
    expect(meanInterval([75])).toBeNull()
    expect(meanInterval([])).toBeNull()
  })

  it('refuses a resample count whose 2.5 % tails are not whole', () => {
    expect(() => meanInterval(LIST, 1_001)).toThrow(/multiple of 40/)
  })
})

describe('the generator', () => {
  it('is mulberry32 — integers only, the same sequence from the same seed', () => {
    const next = generator(1)
    expect([next(), next(), next()]).toEqual([2_693_262_067, 11_749_833, 2_265_367_787])
    const again = generator(1)
    expect(again()).toBe(2_693_262_067)
  })
})
