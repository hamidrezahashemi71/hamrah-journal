import { describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../../shared/broker-day.ts'
import { prepCardBody, type PrepCardInput } from './card-body.ts'

/** F1, the owner's hand numbers for 2026-11-09 (spec §8), at a scale of 100. */
const F1: PrepCardInput = {
  run: { symbol: 'XAUUSD', broker_day: '2026-11-09', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801, atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102 },
  levels: [
    { kind: 'PDH', price_scaled: 410_705, touches_48h: 2 }, { kind: 'PDL', price_scaled: 402_589, touches_48h: 0 },
    { kind: 'OR-H', price_scaled: 413_419, touches_48h: 2 }, { kind: 'OR-L', price_scaled: 405_382, touches_48h: 1 },
    { kind: 'RN-ABOVE', price_scaled: 410_000, touches_48h: null }, { kind: 'RN-BELOW', price_scaled: 405_000, touches_48h: null },
  ],
  priceScale: 100,
  news: null,
  account: null,
  currency: 'USD',
}
const at = (hh: number, mm: number): number => brokerMidnight('2026-11-09') + hh * 3600 + mm * 60

describe('the prep card’s text', () => {
  it('writes F1 in its fixed layout: the reading, the ladder highest first, the news, the account', () => {
    expect(prepCardBody(F1).split('\n')).toEqual([
      'پرپ خودکار 09:30 — XAUUSD · 2026-11-09',
      'ساختار (اندیکاتور): رنج · 0.43 · 8.0 ATR · ATR5 4.27 · ATR1 1.62 · 102 میلهٔ M5',
      '',
      'سطوح:',
      'OR-H 4134.19 ×2',
      'PDH 4107.05 ×2',
      'RN 4100.00 — مگنت',
      'OR-L 4053.82 ×1',
      'RN 4050.00 — مگنت',
      'PDL 4025.89 ×0',
      '',
      'خبر: نامعلوم',
      'حساب: نامعلوم',
    ])
  })

  it('names a trend day’s MM as the structural target', () => {
    const body = prepCardBody({ ...F1, run: { ...F1.run, label: 'DOWN', ratio_bp: -8210 }, levels: [...F1.levels, { kind: 'MM', price_scaled: 397_268, touches_48h: null }] })
    expect(body).toContain('ساختار (اندیکاتور): ترند نزولی · -0.82 · 8.0 ATR')
    expect(body.split('\n').at(-4)).toBe('MM 3972.68 — تارگت ساختاری')
  })

  it('lists the news windows on the broker clock, or says the day has none', () => {
    const news = [{ from_broker_unix: at(15, 15), to_broker_unix: at(15, 55), names: ['CPI', 'Claims'] }]
    expect(prepCardBody({ ...F1, news }).split('\n').slice(-3, -1)).toEqual(['خبر (±15 دقیقه، ساعت بروکر):', '15:15–15:55 CPI، Claims'])
    expect(prepCardBody({ ...F1, news: [] })).toContain('خبر: امروز خبر پرتأثیری نیست')
  })

  it('writes the account line from the guard’s figures — a dash where one was not measured, never a zero', () => {
    const account = { budget_minor: 20_000, budget_halved: true, daily_room_minor: 45_000, total_room_minor: 120_000, half_risk: false }
    expect(prepCardBody({ ...F1, account }).split('\n').at(-1)).toBe('حساب: بودجهٔ امروز 200.00 USD (نصف) · تا سقف روزانه 450.00 · تا سقف کل 1,200.00 · نصف ریسک (3% از پیک): نه')
    const unmeasured = { budget_minor: null, budget_halved: false, daily_room_minor: null, total_room_minor: null, half_risk: null }
    expect(prepCardBody({ ...F1, account: unmeasured }).split('\n').at(-1)).toBe('حساب: بودجهٔ امروز — · تا سقف روزانه — · تا سقف کل — · نصف ریسک (3% از پیک): —')
  })
})
