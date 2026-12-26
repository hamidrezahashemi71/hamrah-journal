import { describe, expect, it } from 'vitest'

import { hypoRHundredths } from './hypo-r.ts'

/**
 * **A missed plan's hypothetical R** (PLAY-1A 1.4, D-994), worked by hand. Red-proofs, each against this file alone:
 * NEITHER read as 0; the reward taken against the stop the wrong way (R:R inverted); the rounding truncated.
 */
const long = { direction: 'LONG' as const, entry_price_scaled: 417_930, stop_price_scaled: 417_250, target_price_scaled: 419_290, target2_price_scaled: null } // 6.80 risk, 13.60 reward
const short = { direction: 'SHORT' as const, entry_price_scaled: 415_230, stop_price_scaled: 415_750, target_price_scaled: 414_190, target2_price_scaled: null } // 5.20 risk, 10.40 reward

describe('a missed plan’s R, read against its own prices', () => {
  it('is its planned R:R on TARGET — 2.00 for a 2R plan, either side', () => {
    expect(hypoRHundredths(long, 'TARGET')).toBe(200)
    expect(hypoRHundredths(short, 'TARGET')).toBe(200)
  })

  it('is −1.00 on STOP, whatever the target', () => {
    expect(hypoRHundredths(long, 'STOP')).toBe(-100)
    expect(hypoRHundredths(short, 'STOP')).toBe(-100)
  })

  /** PLAN-PARTS-2 (D-1244). Red-proof, this file alone: the second target not asked — TARGET read 2.00 for the whole plan. */
  it('is unknown on TARGET for a two-target plan — the verdict names the first target only — and −1.00 on STOP', () => {
    const two = { ...long, target2_price_scaled: 420_650 }
    expect(hypoRHundredths(two, 'TARGET')).toBeNull()
    expect(hypoRHundredths(two, 'STOP')).toBe(-100)
  })

  it('is unknown — never 0 — for NEITHER, AMBIGUOUS and no verdict', () => {
    expect(hypoRHundredths(long, 'NEITHER')).toBeNull()
    expect(hypoRHundredths(long, 'AMBIGUOUS')).toBeNull()
    expect(hypoRHundredths(long, null)).toBeNull()
  })

  it('rounds to the nearest hundredth, a half away from zero', () => {
    // reward 3.00, risk 7.00 → 0.428… → 0.43; reward 0.05, risk 0.40 → 0.125 → 0.13
    expect(hypoRHundredths({ ...long, stop_price_scaled: 417_230, target_price_scaled: 418_230 }, 'TARGET')).toBe(43)
    expect(hypoRHundredths({ direction: 'LONG', entry_price_scaled: 1_000, stop_price_scaled: 960, target_price_scaled: 1_005, target2_price_scaled: null }, 'TARGET')).toBe(13)
  })

  it('is none on levels not on the sides a plan puts them, or missing', () => {
    expect(hypoRHundredths({ ...long, target_price_scaled: 417_000 }, 'TARGET')).toBeNull()
    expect(hypoRHundredths({ ...long, stop_price_scaled: 418_000 }, 'STOP')).toBeNull()
    expect(hypoRHundredths({ ...long, direction: null }, 'TARGET')).toBeNull()
    expect(hypoRHundredths({ ...short, stop_price_scaled: null }, 'STOP')).toBeNull()
  })
})
