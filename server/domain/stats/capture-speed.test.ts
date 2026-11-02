import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, plan, tables, trade } from '../../test-support/stats-tables.ts'
import { medianOf } from './arithmetic.ts'
import { statsOf } from './report.ts'

/**
 * **BRK-3 B «ضبط حرکت» and the speed facts, worked by hand** (D-907). Red-proofs, each against this file alone: a trade
 * whose best move was against him given a capture (the median moves); an even count's median taken as its upper middle.
 */
const D1 = '2026-10-20'
const scope = { account: ACCOUNT, from: D1, to: D1 }

describe('move capture — what the best moves offered, what was kept, what was given back', () => {
  it('takes the median of the captures there are, and sums money first with its R (R5)', () => {
    const capture = statsOf(tables({
      days: [day(D1)],
      trades: [
        trade(D1, '09:00', { net: '4.00', r: '0.40', mfe_money: '10.00', mfe_r: '1.00', capture_pct: '40.00' }),
        trade(D1, '09:10', { net: '-2.00', r: '-0.20', mfe_money: '5.00', mfe_r: '0.50', capture_pct: '-40.00' }),
        // its best move was against him: no capture to take a share of
        trade(D1, '09:20', { net: '-3.00', r: '-0.30', mfe_money: '-1.00', mfe_r: '-0.10', capture_pct: null }),
        trade(D1, '09:30', { net: '6.00', r: '0.60', mfe_money: '8.00', mfe_r: '0.80', capture_pct: '75.00' }),
        // no stop: money only
        trade(D1, '09:40', { net: '1.00', r: null, mfe_money: '2.00', mfe_r: null, capture_pct: null }),
        // no excursion reading: not in the block
        trade(D1, '09:50', { net: '9.00', r: '0.90' }),
      ],
    }), scope).capture
    expect(capture).toEqual({
      n: 5,
      // −40 · 40 · 75 → 40.00 %
      median_capture_hundredths: 4000, capture_n: 3,
      // 10 + 5 − 1 + 8 + 2 = 24.00 · 1.00 + 0.50 − 0.10 + 0.80 = 2.20R over 4
      available: { net_minor: 2400, r_hundredths: 220, r_n: 4 },
      // 4 − 2 − 3 + 6 + 1 = 6.00 · 0.40 − 0.20 − 0.30 + 0.60 = 0.50R over 4
      realised: { net_minor: 600, r_hundredths: 50, r_n: 4 },
      // 24.00 − 6.00 = 18.00 · (0.60 + 0.70 + 0.20 + 0.20) = 1.70R over the 4 with both
      given_back: { net_minor: 1800, r_hundredths: 170, r_n: 4 },
    })
  })
})

describe('speed — analysis → plan, plan → send', () => {
  it('takes each median over the plans that have it', () => {
    const speed = statsOf(tables({
      days: [day(D1)],
      plans: [
        plan(D1, { analysis_to_plan_s: '120', plan_to_send_s: '30' }),
        plan(D1, { analysis_to_plan_s: '300', plan_to_send_s: '45' }),
        plan(D1, { analysis_to_plan_s: '60', plan_to_send_s: null }),
        plan(D1, { analysis_to_plan_s: null, plan_to_send_s: '90' }),
        plan(D1, { analysis_to_plan_s: '600' }),
        // re-pointed by hand to an analysis written after the plan: no time from analysis to plan (data-integrity-reviewer, m1)
        plan(D1, { analysis_to_plan_s: '-900' }),
      ],
    }), scope).speed
    // 60 · 120 · 300 · 600 → (120 + 300) ÷ 2 = 210, the negative left out; 30 · 45 · 90 → 45
    expect(speed).toEqual({ analysis_to_plan: { median_s: 210, n: 4 }, plan_to_send: { median_s: 45, n: 3 } })
  })

  it('rounds an even count’s middle half away from zero, and has no median of nothing', () => {
    expect([medianOf([1, 2]), medianOf([-2, -1]), medianOf([7]), medianOf([])]).toEqual([2, -2, 7, null])
  })
})
