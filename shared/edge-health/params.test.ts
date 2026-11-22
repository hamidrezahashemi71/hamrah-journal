import { describe, expect, it } from 'vitest'

import { E1_WAIT_BARS } from '../sim/player/decide.ts'
import { SP2L_RULES } from '../sp2l/params.ts'
import { roundHalfAway, SIGNAL1_PYRAMID } from './params.ts'

/**
 * **The declared candidate is `pyramid_run.py <out> 2.0 1.0 0.5 2` with `P` — and nothing else** (R1, D-886). A change
 * here is an owner's ruling with a new backtest folder; this test is where it would have to be said.
 */
describe('SIGNAL1_PYRAMID is the reference\'s run of pyr_rr2.0_max2', () => {
  it('holds its argv: rr 2.0, atr_k 1.0, add_frac 0.5, max 2 trades a day', () => {
    expect(SIGNAL1_PYRAMID.id).toBe('pyr_rr2.0_max2')
    expect([SIGNAL1_PYRAMID.rewardR, SP2L_RULES.atrK, SIGNAL1_PYRAMID.addFraction, SIGNAL1_PYRAMID.maxTradesPerDay])
      .toEqual([2, { num: 1, den: 1 }, { num: 1, den: 2 }, 2])
  })

  it('holds its P: 1 % risk, −2 % day, 10 000 start, 6-bar wait, flat 23:50, spread 0.30, commission 6.30 per lot', () => {
    expect(SIGNAL1_PYRAMID).toMatchObject({
      riskBp: 100, dayStopBp: 200, startBalanceMinor: 1_000_000, e1WaitBars: 6, dayEndMinute: 23 * 60 + 50,
      spreadWithoutBars: { num: 3, den: 10 }, commissionPerLotMinor: 630,
    })
    expect(SIGNAL1_PYRAMID.e1WaitBars).toBe(E1_WAIT_BARS)
  })

  it('holds the brief\'s window and sample: 60 days, «نمونه کم» under 8 trend days; the catch-up before 09:30', () => {
    expect([SIGNAL1_PYRAMID.windowDays, SIGNAL1_PYRAMID.fewTrendDays, SIGNAL1_PYRAMID.catchUpBeforeMinute, SIGNAL1_PYRAMID.saturdayFromMinute]).toEqual([60, 8, 9 * 60 + 30, 60])
  })

  // SIG-HIST-1 (D-1073; data-integrity-reviewer on its design): the daily pass and the weekly one write the same
  // `signal_shadow_outcomes` rows by this one rule, and a row carries no version of it — so the whole of it is pinned
  // here, a field added or changed alike. Rows written before such a change would silently differ from rows after it.
  it('is exactly this, every field — the rule both passes write the shadow outcomes by', () => {
    expect(SIGNAL1_PYRAMID).toStrictEqual({
      id: 'pyr_rr2.0_max2', rewardR: 2, addFraction: { num: 1, den: 2 }, maxTradesPerDay: 2, riskBp: 100, dayStopBp: 200,
      startBalanceMinor: 1_000_000, e1WaitBars: 6, dayEndMinute: 23 * 60 + 50, spreadWithoutBars: { num: 3, den: 10 },
      commissionPerLotMinor: 630, windowDays: 60, catchUpBeforeMinute: 9 * 60 + 30, saturdayFromMinute: 60, fewTrendDays: 8,
    })
  })
})

describe('roundHalfAway', () => {
  it.each([[5, 10, 1], [-5, 10, -1], [4, 10, 0], [-4, 10, 0], [15, 10, 2], [-15, 10, -2], [0, 7, 0]])('%i / %i → %i', (n, d, expected) => {
    expect(roundHalfAway(n, d)).toBe(expected)
  })
})
