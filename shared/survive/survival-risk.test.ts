import { describe, expect, it } from 'vitest'

import { survivalRiskBp } from './survival-risk.ts'

/**
 * **R32 «سقف ریسک بقا»** (SURVIVE-1 §2, D-777): total limit % / (worst drawdown in R × safety), one whole basis point
 * rounded half up. His own figures are the first case: FeneFX 12 %, SP2L's third backtest period −11 R, safety 1.5.
 *
 * Red-proofs, each against this file alone: floored instead of rounded (72); the safety factor left out (109); a null
 * worst drawdown read as zero — each turned a case below red.
 */
describe('the survival risk per trade', () => {
  it('is 0.73 % on FeneFX’s 12 % with an 11 R worst drawdown and a safety of 1.5', () => {
    expect(survivalRiskBp(1_200, 1_100, 150)).toBe(73) // 72.727…
  })

  it.each([
    ['exact', 1_200, 800, 150, 100], // 12 / (8 × 1.5)
    ['half rounds up', 1_000, 1_000, 160, 63], // 62.5
    ['just under half rounds down', 1_000, 1_100, 150, 61], // 60.606…
    ['no safety margin', 1_200, 1_100, 100, 109], // 109.09…
  ])('%s', (_label, total, dd, safety, expected) => {
    expect(survivalRiskBp(total, dd, safety)).toBe(expected)
  })

  it('says nothing while the total limit or the worst drawdown is not set', () => {
    expect(survivalRiskBp(null, 1_100, 150)).toBeNull()
    expect(survivalRiskBp(1_200, null, 150)).toBeNull()
  })
})
