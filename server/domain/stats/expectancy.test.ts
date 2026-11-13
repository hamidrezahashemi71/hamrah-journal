import { describe, expect, it } from 'vitest'

import type { Figure } from './arithmetic.ts'
import { expectancyOf, winLossOf } from './expectancy.ts'

/**
 * **Expectancy, average win and loss, and their ratio** (STATS-1C A1, A2; D-986), worked by hand. Red-proofs, each against
 * this file alone: an unknown R read as 0 in the mean; a breakeven counted as a win; the ratio from rounded means.
 */
const f = (net: number, r: number | null): Figure => ({ net_minor: net, r_hundredths: r })

describe('expectancyOf', () => {
  it('is the mean per trade — money over n, R over the trades with an R — and counts the rest as unknown, never 0', () => {
    // nets 9.42 −4.71 4.71 −2.35, R +2 −1 +1 and one unknown: money 7.07 ÷ 4 = 1.7675 → 1.77; R 2.00 ÷ 3 = 0.6667 → 0.67.
    const figures = [f(942, 200), f(-471, -100), f(471, 100), f(-235, null)]
    expect(expectancyOf(figures)).toMatchObject({ n: 4, net_minor: 177, r_hundredths: 67, r_n: 3, r_unknown_n: 1 })
  })

  it('carries a 95 % interval of the R mean that brackets it, and none under two known R’s', () => {
    const many = expectancyOf([f(942, 200), f(-471, -100), f(471, 100), f(-471, -100), f(942, 200)])
    expect(many?.r_low_hundredths).toBeLessThanOrEqual(many?.r_hundredths ?? Number.NaN)
    expect(many?.r_high_hundredths).toBeGreaterThanOrEqual(many?.r_hundredths ?? Number.NaN)
    expect(expectancyOf([f(942, 200), f(-235, null)])).toMatchObject({ r_hundredths: 200, r_n: 1, r_low_hundredths: null, r_high_hundredths: null })
  })

  it('has no R at all when no trade has one, and no expectancy with no trade', () => {
    expect(expectancyOf([f(500, null), f(-100, null)])).toMatchObject({ n: 2, net_minor: 200, r_hundredths: null, r_n: 0, r_unknown_n: 2, r_low_hundredths: null })
    expect(expectancyOf([])).toBeNull()
  })
})

describe('winLossOf', () => {
  it('splits by net — a net of exactly 0 in neither — each side with its own R, and the ratio from the sums', () => {
    // wins 9.42 (2R) and 4.71 (1R): mean 7.07 · 1.50R. Losses −4.71 (−1R) and −0.12 (a «سر به سر» close, −0.03R):
    // mean −2.415 → −2.42 · −0.515 → −0.52R. Ratio 14.13 × 2 ÷ (4.83 × 2) = 2.9255 → 2.93; R 3.00 × 2 ÷ (1.03 × 2) → 2.91.
    const result = winLossOf([f(942, 200), f(-471, -100), f(471, 100), f(-12, -3), f(0, 0)])
    expect(result.wins).toEqual({ n: 2, sum: { net_minor: 1413, r_hundredths: 300, r_n: 2 }, per_trade: { net_minor: 707, r_hundredths: 150, r_n: 2 } })
    expect(result.losses).toEqual({ n: 2, sum: { net_minor: -483, r_hundredths: -103, r_n: 2 }, per_trade: { net_minor: -242, r_hundredths: -52, r_n: 2 } })
    expect(result.flat_n).toBe(1)
    expect(result.payoff).toEqual({ net_hundredths: 293, r_hundredths: 291 })
  })

  it('has no ratio with no loss, and no R ratio when a side has no R — or an R that disagrees with its net (m5)', () => {
    expect(winLossOf([f(942, 200), f(471, 100)]).payoff).toBeNull()
    expect(winLossOf([f(942, 200), f(-471, null)]).payoff).toEqual({ net_hundredths: 200, r_hundredths: null })
    expect(winLossOf([f(942, -10), f(-471, -100)]).payoff).toEqual({ net_hundredths: 200, r_hundredths: null })
  })
})
