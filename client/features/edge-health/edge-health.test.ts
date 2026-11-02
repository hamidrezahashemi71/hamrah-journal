import { describe, expect, it } from 'vitest'

import type { EdgeHealthView } from '../../../shared/edge-health/view.ts'
import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'
import { healthLines, tradeGapLine } from './lines.ts'
import en from './locale/en.ts'
import fa from './locale/fa.ts'

/**
 * **SIG-C's lines, whole** (D-889; FARSI_COPY_REVIEW §107, approved 2026-11-02) — the brief's «سلامت لبه ۶۰ روز: +9.8R · ۱۱ روز ترند
 * · افت ۵.۱٪» in the journal's own figures (Latin, R and % to two places), «نمونه کم» under 8 trend days, the week's
 * gap only when the week holds a taken signal, and the #trade's backtest line.
 */
const HEALTH = {
  period_from: '2026-08-05', period_to: '2026-10-30', days: 60, trend_days: 11, trades: 18,
  sum_r_hundredths: 980, net_minor: 101_250, max_dd_bp: 510, max_dd_minor: 52_000, few_trend_days: false,
}
const view = (over: Partial<EdgeHealthView> = {}): EdgeHealthView => ({ currency: 'USD', health: HEALTH, week: null, ...over })

describe('the header\'s line', () => {
  it('says the brief\'s three figures, in Farsi and English', () => {
    expect(healthLines(view(), fa)).toEqual({ health: 'سلامت لبه 60 روز: +9.80R · 11 روز ترند · افت 5.10%', few: false, week: null })
    expect(healthLines(view(), en)?.health).toBe('Edge health, 60 days: +9.80R · 11 trend days · drawdown 5.10%')
  })

  it('is greyed «نمونه کم» under 8 trend days — a negative R with its real minus', () => {
    const few = view({ health: { ...HEALTH, trend_days: 7, sum_r_hundredths: -235, few_trend_days: true } })
    expect(healthLines(few, fa)).toEqual({ health: 'سلامت لبه 60 روز: −2.35R · 7 روز ترند · افت 5.10% · نمونه کم', few: true, week: null })
  })

  it('adds the week\'s execution gap, money first (R5), when the week holds a taken signal', () => {
    const week = view({ week: { from: '2026-10-26', to: '2026-11-01', trades: 2, gap_r_hundredths: -35, gap_minor: -4_200 } })
    expect(healthLines(week, fa)?.week).toBe('فاصلهٔ اجرا، هفتهٔ گذشته: −42.00 USD · −0.35R · 2 معامله')
    expect(healthLines(week, en)?.week).toBe('Execution gap, last week: −42.00 USD · −0.35R · 2 trades')
  })

  it('says nothing before the first weekly run — absent, never a zero', () => {
    expect(healthLines(view({ health: null }), fa)).toBeNull()
    expect(healthLines(null, fa)).toBeNull()
  })
})

describe('the #trade\'s backtest line', () => {
  const row: SignalReconciliation = {
    signal_id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-000000000002', trade_card_id: '00000000-0000-4000-8000-000000000003',
    price_scale: 100, bt_outcome: 'TARGET', bt_fill_time: 1_760_000_040, bt_fill_scaled: 412_919, bt_exit_time: 1_760_000_640, bt_exit_scaled: 412_247,
    real_fill_time: 1_760_000_050, real_fill_scaled: 412_900, real_exit_time: 1_760_000_700, real_exit_scaled: 412_300,
    volume_lots_hundredths: 19, real_r_hundredths: 96, bt_r_hundredths: 108, gap_r_hundredths: -12, real_net_minor: 10_200, bt_net_minor: 11_400, gap_minor: -1_200,
    reconciled_at: '2026-11-07T01:00:00+03:30',
  }

  it('names the backtest\'s fill and exit at the symbol\'s decimals, its outcome, and the gap', () => {
    expect(tradeGapLine(row, 'USD', fa)).toBe('بک‌تست: ورود 4129.19 · خروج 4122.47 (هدف) — فاصله −0.12R · −12.00 USD')
    expect(tradeGapLine(row, 'USD', en)).toBe('Backtest: entry 4129.19 · exit 4122.47 (target) — gap −0.12R · −12.00 USD')
  })

  it('says «پر نشد» when the backtest\'s limit never filled — the gap is all his', () => {
    const unfilled = { ...row, bt_outcome: 'UNFILLED' as const, bt_fill_time: null, bt_fill_scaled: null, bt_exit_time: null, bt_exit_scaled: null, bt_r_hundredths: 0, bt_net_minor: 0, gap_r_hundredths: 96, gap_minor: 10_200 }
    expect(tradeGapLine(unfilled, 'USD', fa)).toBe('بک‌تست: پر نشد — فاصله +0.96R · +102.00 USD')
  })

  it('draws nothing on a trade no signal was matched to', () => {
    expect(tradeGapLine(null, 'USD', fa)).toBeNull()
  })
})
