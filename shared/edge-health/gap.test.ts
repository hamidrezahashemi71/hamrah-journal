import { describe, expect, it } from 'vitest'

import { gapOf, type GapInput } from './gap.ts'

/**
 * **The gap arithmetic** (the brief's test; the owner's ruling R3 of 2026-11-02, D-887): both sides on the signal's own
 * 1R, leg 1, hundredths half away from zero; the money beside it at his volume.
 *
 * The signal: E1 4000.000, SL 3997.814 — 1R = 2.186.
 */

const XAUUSD = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const REFERENCE_COST = { num: 3000, den: 10 }

function long(overrides: Partial<GapInput> = {}): GapInput {
  return {
    instrument: XAUUSD, side: 'LONG', e1_scaled: 4_000_000, sl_scaled: 3_997_814,
    backtest: { exit_scaled: 4_004_371 },
    real: { fill_scaled: 4_000_200, exit_scaled: 4_004_000, net_minor: 12_000, volume_lots_hundredths: 20 },
    spread: REFERENCE_COST, ...overrides,
  }
}

describe('the gap in R, on the signal\'s 1R', () => {
  it('is his R − the backtest\'s: (4.000 − 0.200) ÷ 2.186 = 1.74 against 4.371 ÷ 2.186 = 2.00 → −0.26', () => {
    expect(gapOf(long())).toMatchObject({ real_r_hundredths: 174, bt_r_hundredths: 200, gap_r_hundredths: -26 })
  })

  it('measures a SHORT the other way', () => {
    const short = gapOf(long({
      side: 'SHORT', e1_scaled: 4_000_000, sl_scaled: 4_002_186, backtest: { exit_scaled: 3_995_629 },
      real: { fill_scaled: 3_999_800, exit_scaled: 3_996_000, net_minor: 12_000, volume_lots_hundredths: 20 },
    }))
    expect(short).toMatchObject({ real_r_hundredths: 174, bt_r_hundredths: 200, gap_r_hundredths: -26 })
  })

  it('gives the whole of his R to the gap when the backtest\'s limit never filled', () => {
    expect(gapOf(long({ backtest: null }))).toEqual({ real_r_hundredths: 174, bt_r_hundredths: 0, gap_r_hundredths: 174, real_net_minor: 12_000, bt_net_minor: 0, gap_minor: 12_000 })
  })

  it('rounds an exact half away from zero: ±0.010 on a 1R of 2.000 is ±0.5 hundredth → ±1', () => {
    const half = { fill_scaled: 4_000_000, exit_scaled: 4_000_010, net_minor: 0, volume_lots_hundredths: 1 }
    expect(gapOf(long({ sl_scaled: 3_998_000, real: half })).real_r_hundredths).toBe(1)
    expect(gapOf(long({ sl_scaled: 3_998_000, real: { ...half, exit_scaled: 3_999_990 } })).real_r_hundredths).toBe(-1)
  })
})

describe('the money beside it (R5)', () => {
  it('is his net − the backtest\'s leg 1 at his own volume, with the reference\'s costs', () => {
    // 4.371 × 0.20 × 100 = 87.42; spread 0.30 × 0.20 × 100 = 6.00; commission 6.30 × 0.20 = 1.26 → 80.16.
    expect(gapOf(long())).toMatchObject({ real_net_minor: 12_000, bt_net_minor: 8_016, gap_minor: 12_000 - 8_016 })
  })

  it('refuses a signal with no distance to its stop', () => {
    expect(() => gapOf(long({ sl_scaled: 4_000_000 }))).toThrow(/no R/)
  })
})
