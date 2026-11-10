import { describe, expect, it } from 'vitest'

import type { InstrumentSpec } from '../risk.ts'
import type { OhlcBar } from '../sp2l/bars.ts'
import { bar, calm, clock, LEVELS, morning, P, setup, syntheticDay } from './fixtures/synthetic-day.ts'
import { SIGNAL1_PYRAMID } from './params.ts'
import { shadowOutcomes, type ShadowSignal } from './shadow.ts'

/**
 * **A shadow signal's outcome, by hand** (SIG-C-SHADOW item 1, D-951). Hand-built days at FeneFX's scale (`synthetic-day.ts`:
 * E1 = P + 0.650, SL = P − 1.536, TP = P + 5.021, the add at P + 2.836 — a risk of 2.186). Every figure below is worked out
 * here, not read back from the code:
 *
 * - lots: ⌊1 % of 10 000.00 ÷ (2.186 × 100)⌋ = ⌊0.4574…⌋ → 0.45; leg 2 ⌊0.225⌋ → 0.22. Costs: 0.30 spread × 100 oz and
 *   6.30 a lot — 13.50 + 2.835 on 0.45 lots, 6.60 + 1.386 on 0.22.
 * - TARGET: leg 1 4.371 × 0.45 × 100 = 196.695 − 16.335 = 180.36; leg 2 from the add, 2.185 × 0.22 × 100 = 48.07 − 7.986 =
 *   40.084 → 40.08; net 220.44 → R 2.20.
 * - STOP: −2.186 × 45 = −98.37, − 16.335 = −114.705 → −114.71 (half away from zero) → R −1.15.
 * - TIME at P (−0.650): −29.25 − 16.335 = −45.585 → −45.59 → R −0.46.
 */

const XAUUSD: InstrumentSpec = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const DAY = '2026-10-14'
const NEXT = '2026-10-15'

const signalAt = (day: string, hhmm: string): ShadowSignal => ({
  id: `${day} ${hhmm}`, signal_time: clock(day, hhmm), side: 'LONG', e1_scaled: LEVELS.e1, sl_scaled: LEVELS.sl, tp_scaled: LEVELS.tp,
})
const closeOfDay = (day: string): OhlcBar => bar(clock(day, '23:50'), P - 100, P + 100, P)

describe('the shadow outcome of each signal (SIG-C-SHADOW, D-951)', () => {
  // 10:30 reaches the target, 11:00 its stop, 11:30 is still open at 23:50 — the third of the day.
  const bars = [...syntheticDay(DAY, 'FLAT', [['10:30', 'win'], ['11:00', 'loss'], ['11:30', 'open']]), closeOfDay(DAY)]
  const signals = ['10:30', '11:00', '11:30'].map((hhmm) => signalAt(DAY, hhmm))

  it('walks a TARGET, a STOP and a TIME exit to the minor unit, at the candidate size on 10 000.00', () => {
    const { results, withheld } = shadowOutcomes({ bars, instrument: XAUUSD }, signals)
    expect(withheld).toEqual([])
    expect(results).toEqual([
      {
        signal_id: `${DAY} 10:30`, day_rule: 'TAKEN', outcome: 'TARGET', fill_time: clock(DAY, '10:32'), fill_scaled: LEVELS.e1,
        exit_time: clock(DAY, '10:33'), exit_scaled: LEVELS.tp, leg2_time: clock(DAY, '10:33'), lots_hundredths: 45, lots2_hundredths: 22,
        net_minor: 22_044, r_hundredths: 220,
      },
      {
        signal_id: `${DAY} 11:00`, day_rule: 'TAKEN', outcome: 'STOP', fill_time: clock(DAY, '11:02'), fill_scaled: LEVELS.e1,
        exit_time: clock(DAY, '11:03'), exit_scaled: LEVELS.sl, leg2_time: null, lots_hundredths: 45, lots2_hundredths: 0,
        net_minor: -11_471, r_hundredths: -115,
      },
      {
        signal_id: `${DAY} 11:30`, day_rule: 'CAPPED', outcome: 'TIME', fill_time: clock(DAY, '11:32'), fill_scaled: LEVELS.e1,
        exit_time: clock(DAY, '23:50'), exit_scaled: P, leg2_time: null, lots_hundredths: 45, lots2_hundredths: 0,
        net_minor: -4_559, r_hundredths: -46,
      },
    ])
  })

  it('stops a day at −2 % realised: with no cap, the third signal after two stops is DAY_STOP', () => {
    const lossDay = [...syntheticDay(DAY, 'FLAT', [['10:30', 'loss'], ['11:00', 'loss'], ['11:30', 'open']]), closeOfDay(DAY)]
    const { results } = shadowOutcomes({ bars: lossDay, instrument: XAUUSD }, signals, { ...SIGNAL1_PYRAMID, maxTradesPerDay: 9 })
    expect(results.map((one) => `${one.day_rule} ${one.outcome} ${String(one.net_minor)}`)).toEqual(['TAKEN STOP -11471', 'TAKEN STOP -11471', 'DAY_STOP TIME -4559'])
  })

  it('says BUSY while a taken trade is open, and UNFILLED when the limit is never reached in its six rows', () => {
    // 10:30 fills and stays open to 23:50; the 11:00 setup's six rows sit above its E1 (lows P + 0.700 > P + 0.650).
    const day = [
      ...morning(NEXT, 'FLAT'), ...calm(clock(NEXT, '09:30'), clock(NEXT, '10:30')), ...setup(clock(NEXT, '10:30')),
      bar(clock(NEXT, '10:32'), LEVELS.e1, P + 900, P + 800), ...calm(clock(NEXT, '10:33'), clock(NEXT, '11:00')),
      ...setup(clock(NEXT, '11:00')), ...calm(clock(NEXT, '11:02'), clock(NEXT, '16:00'), P + 1200), closeOfDay(NEXT),
    ]
    const { results } = shadowOutcomes({ bars: day, instrument: XAUUSD }, [signalAt(NEXT, '10:30'), signalAt(NEXT, '11:00')])
    expect(results.map((one) => [one.day_rule, one.outcome, one.fill_time, one.net_minor, one.r_hundredths, one.lots_hundredths])).toEqual([
      ['TAKEN', 'TIME', clock(NEXT, '10:32'), -4_559, -46, 45],
      ['BUSY', 'UNFILLED', null, 0, 0, 45],
    ])
  })

  it('starts every day afresh: a day is judged on its own signals only', () => {
    const both = [...bars, ...syntheticDay(NEXT, 'FLAT', [['10:30', 'win']]), closeOfDay(NEXT)]
    const { results } = shadowOutcomes({ bars: both, instrument: XAUUSD }, [...signals, signalAt(NEXT, '10:30')])
    expect(results.map((one) => `${one.signal_id} ${one.day_rule} ${String(one.net_minor)}`)).toEqual([
      `${DAY} 10:30 TAKEN 22044`, `${DAY} 11:00 TAKEN -11471`, `${DAY} 11:30 CAPPED -4559`, `${NEXT} 10:30 TAKEN 22044`,
    ])
  })

  it('withholds a whole day when the bars end inside a walk, or a signal has no bar — never a guessed row', () => {
    const cut = syntheticDay(DAY, 'FLAT', [['10:30', 'win'], ['11:00', 'loss'], ['11:30', 'open']]) // no 23:50: 11:30 never ends
    expect(shadowOutcomes({ bars: cut, instrument: XAUUSD }, signals)).toEqual({
      results: [],
      withheld: [
        { signal_id: `${DAY} 10:30`, reason: 'DAY_INCOMPLETE' }, { signal_id: `${DAY} 11:00`, reason: 'DAY_INCOMPLETE' },
        { signal_id: `${DAY} 11:30`, reason: 'UNFINISHED' },
      ],
    })
    const missing = shadowOutcomes({ bars, instrument: XAUUSD }, [...signals, signalAt(DAY, '17:00')]) // no bar 16:00 → 23:50
    expect(missing.results).toEqual([])
    expect(missing.withheld.map((one) => one.reason)).toEqual(['DAY_INCOMPLETE', 'DAY_INCOMPLETE', 'DAY_INCOMPLETE', 'NO_BAR'])
  })

  it('withholds an unfilled limit until its six rows are read', () => {
    const early = syntheticDay(DAY, 'FLAT', [['10:30', 'win']]).filter((one) => one.time < clock(DAY, '10:32'))
    expect(shadowOutcomes({ bars: early, instrument: XAUUSD }, [signalAt(DAY, '10:30')]).withheld).toEqual([{ signal_id: `${DAY} 10:30`, reason: 'UNFINISHED' }])
  })

  it('withholds alone a signal too wide for the minimum lot, as the weekly run skips it', () => {
    const wide = { ...signalAt(DAY, '10:30'), sl_scaled: LEVELS.e1 - 200_000 } // a 200.000 risk: ⌊0.005⌋ lots
    const { results, withheld } = shadowOutcomes({ bars, instrument: XAUUSD }, [wide, signals[1] as ShadowSignal])
    expect(withheld).toEqual([{ signal_id: `${DAY} 10:30`, reason: 'NO_SIZE' }])
    expect(results.map((one) => `${one.day_rule} ${one.outcome}`)).toEqual(['TAKEN STOP'])
  })
})
