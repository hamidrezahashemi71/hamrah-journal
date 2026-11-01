import { describe, expect, it } from 'vitest'

import type { EdgeHealth, SignalReconciliation } from '../schemas/edge-health.ts'
import { edgeHealthViewOf, weekDaysOf } from './view.ts'

/** **What the header reads** (D-889): the newest run, «نمونه کم» under 8 trend days, the week's gap summed on read. */
const RUN: EdgeHealth = {
  id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-000000000002', symbol: 'XAUUSD',
  period_from: '2026-08-05', period_to: '2026-10-30', days: 60, trend_days: 8, trades: 1, sum_r_hundredths: 220, net_minor: 22_044,
  start_balance_minor: 1_000_000, max_dd_bp: 0, max_dd_minor: 0, by_hour: [{ hour: 10, trades: 1, sum_r_hundredths: 220, net_minor: 22_044 }],
  price_scale: 1000, computed_at: '2026-10-31T02:00:00+03:30',
}
const gap = (gap_r_hundredths: number, gap_minor: number): SignalReconciliation => ({
  signal_id: crypto.randomUUID(), account_id: RUN.account_id, trade_card_id: crypto.randomUUID(), price_scale: 1000, bt_outcome: 'UNFILLED',
  bt_fill_time: null, bt_fill_scaled: null, bt_exit_time: null, bt_exit_scaled: null, real_fill_time: 1, real_fill_scaled: 1, real_exit_time: 2, real_exit_scaled: 1,
  volume_lots_hundredths: 1, real_r_hundredths: gap_r_hundredths, bt_r_hundredths: 0, gap_r_hundredths, real_net_minor: gap_minor, bt_net_minor: 0, gap_minor,
  reconciled_at: RUN.computed_at,
})

describe('the broker week', () => {
  it.each([['2026-10-30', '2026-10-26'], ['2026-10-26', '2026-10-26'], ['2026-11-01', '2026-10-26'], ['2026-11-02', '2026-11-02']])('%s is in the week of Monday %s', (day, monday) => {
    expect(weekDaysOf(day).from).toBe(monday)
  })
})

describe('the view', () => {
  it('is nothing before the first run', () => {
    expect(edgeHealthViewOf('USD', null, [])).toEqual({ currency: 'USD', health: null, week: null })
  })

  it('flags a sample under 8 trend days — 8 is enough, 7 is not', () => {
    expect(edgeHealthViewOf('USD', RUN, []).health?.few_trend_days).toBe(false)
    expect(edgeHealthViewOf('USD', { ...RUN, trend_days: 7 }, []).health?.few_trend_days).toBe(true)
  })

  it('sums the week\'s gaps, R and money, and says no week with none', () => {
    expect(edgeHealthViewOf('USD', RUN, []).week).toBeNull()
    expect(edgeHealthViewOf('USD', RUN, [gap(-20, -2_100), gap(-15, -2_100)]).week).toEqual({ from: '2026-10-26', to: '2026-11-01', trades: 2, gap_r_hundredths: -35, gap_minor: -4_200 })
  })
})
