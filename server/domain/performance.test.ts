import { describe, expect, it } from 'vitest'

import type { DayLossInput } from './balance.ts'
import { accountPerformance } from './performance.ts'

/**
 * HEADER-1 (D-558). Every expected value was worked out by hand:
 *
 *   10,000,000  opening (100,000.00)
 *   + 530,317   2026-10-01 result (+5,303.17)   → +5.30%
 */
const OPENING = 10_000_000
const OPENED_ON = '2026-09-30'

function result(id: string, day: string, profit: number, loss: number): DayLossInput {
  return {
    id, kind: 'RESULT', day, occurred_at: `${day}T10:00:00+03:30`, profit_minor: profit, loss_minor: loss,
    commission_minor: null, swap_minor: null, amount_minor: null, sort_index: 0,
  }
}

function deposit(id: string, day: string, amount: number): DayLossInput {
  return {
    id, kind: 'BALANCE', day, occurred_at: `${day}T11:00:00+03:30`, profit_minor: null, loss_minor: null,
    commission_minor: null, swap_minor: null, amount_minor: amount, sort_index: 0,
  }
}

describe('accountPerformance', () => {
  it('is the change since the start, to two decimals of a percent', () => {
    expect(accountPerformance(OPENING, [result('r1', '2026-10-01', 530_317, 0)], OPENED_ON)).toEqual({
      change_minor: 530_317, change_bp: 530, drawdown_minor: 0, drawdown_bp: 0, peak_day: '2026-10-01',
    })
  })

  it('leaves a deposit and a withdrawal out of both figures', () => {
    const cards = [
      result('r1', '2026-10-01', 530_317, 0),
      deposit('d1', '2026-10-02', 5_000_000),
      deposit('w1', '2026-10-03', -2_000_000),
    ]
    expect(accountPerformance(OPENING, cards, OPENED_ON)).toEqual({
      change_minor: 530_317, change_bp: 530, drawdown_minor: 0, drawdown_bp: 0, peak_day: '2026-10-01',
    })
  })

  it('measures the fall from the highest end of day after a losing day', () => {
    // +2,000.00 → peak 102,000.00 on 10-01; −1,200.00 on 10-02 → 1,200 / 102,000 = 1.1764…% → 118 bp.
    const cards = [result('r1', '2026-10-01', 200_000, 0), result('r2', '2026-10-02', 0, 120_000)]
    expect(accountPerformance(OPENING, cards, OPENED_ON)).toEqual({
      change_minor: 80_000, change_bp: 80, drawdown_minor: 120_000, drawdown_bp: 118, peak_day: '2026-10-01',
    })
  })

  it('judges the end of the day, not a moment inside it', () => {
    // 10-01 goes +3,000 then −2,500 within the day: its end is +500, so that is the peak, not +3,000.
    const cards = [result('a', '2026-10-01', 300_000, 0), result('b', '2026-10-01', 0, 250_000), result('c', '2026-10-02', 0, 10_000)]
    expect(accountPerformance(OPENING, cards, OPENED_ON)).toMatchObject({ drawdown_minor: 10_000, peak_day: '2026-10-01' })
  })

  it('reads 0.00% at a new high', () => {
    const cards = [result('r1', '2026-10-01', 0, 50_000), result('r2', '2026-10-02', 150_000, 0)]
    expect(accountPerformance(OPENING, cards, OPENED_ON)).toMatchObject({ drawdown_minor: 0, drawdown_bp: 0, peak_day: '2026-10-02' })
  })

  it('measures from the start while the account has never been above it', () => {
    expect(accountPerformance(OPENING, [result('r1', '2026-10-01', 0, 12_345)], OPENED_ON)).toEqual({
      change_minor: -12_345, change_bp: -12, drawdown_minor: 12_345, drawdown_bp: 12, peak_day: OPENED_ON,
    })
  })

  it('rounds a half basis point away from zero, for a gain and a loss alike', () => {
    // 50 / 1,000,000 = 0.5 bp exactly: +0.01% for the gain, −0.01% for the loss — never −0.00%.
    expect(accountPerformance(1_000_000, [result('g', '2026-10-01', 50, 0)], OPENED_ON).change_bp).toBe(1)
    expect(accountPerformance(1_000_000, [result('l', '2026-10-01', 0, 50)], OPENED_ON).change_bp).toBe(-1)
  })

  it('is all zero with no cards', () => {
    expect(accountPerformance(OPENING, [], OPENED_ON)).toEqual({
      change_minor: 0, change_bp: 0, drawdown_minor: 0, drawdown_bp: 0, peak_day: OPENED_ON,
    })
  })

  it('gives no percentage when there is no starting balance to divide by', () => {
    expect(accountPerformance(0, [result('r1', '2026-10-01', 10_000, 0)], OPENED_ON)).toMatchObject({ change_bp: null, drawdown_bp: 0 })
  })
})
