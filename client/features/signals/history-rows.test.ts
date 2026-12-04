import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SignalHistoryRow } from '../../../shared/schemas/signal-history.ts'
import type { Signal, SignalsDayView } from '../../../shared/schemas/signal.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { daySummary, signedR, verdictWord } from './rows.ts'
import { SignalList } from './SignalsBox.tsx'

/**
 * **The day's list on every day** (SIG-HIST-1, D-1075): the summary on top, each row's outcome and R, what he did with his
 * own R beside, the rule's day apart (his Q2), the levels under the row's press — his Q3's words (Set A).
 */
const base: Signal = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD',
  signal_time: Date.UTC(2026, 10, 18, 10, 51) / 1000, broker_day: '2026-11-18', side: 'LONG',
  e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 120,
  context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-18T11:23:05+03:30',
}
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444']
const signals: Signal[] = ids.map((id, at) => ({ ...base, id, signal_time: base.signal_time + at * 1800 }))
const judged = (outcome: 'TARGET' | 'STOP' | 'UNFILLED', r: number, day_rule: 'TAKEN' | 'BUSY' = 'TAKEN'): SignalHistoryRow['verdict'] =>
  ({ state: 'JUDGED', outcome, day_rule, net_minor: r * 100, r_hundredths: r })
const line = (at: number, verdict: SignalHistoryRow['verdict'], action: SignalHistoryRow['action'] = 'LET_PASS', real: SignalHistoryRow['real'] = { state: 'NONE' }): SignalHistoryRow =>
  ({ signal_id: ids[at] ?? '', verdict, action, plan_card_id: null, trade_card_id: action === 'TAKEN' ? 'a5a5a5a5-a5a5-4a5a-8a5a-a5a5a5a5a5a5' : null, real })
const history: SignalHistoryRow[] = [
  line(0, judged('TARGET', 220), 'TAKEN', { state: 'CLOSED', net_minor: 8_400, r_hundredths: 192 }),
  line(1, judged('STOP', -100, 'BUSY')),
  line(2, judged('UNFILLED', 0), 'UNKNOWN'),
  line(3, { state: 'NO_BAR' }),
]
const view = (rows: SignalHistoryRow[] = history, shown: Signal[] = signals): SignalsDayView => ({ day: '2026-11-18', signals: shown, reading: 'OK', plans: [], history: rows, currency: 'USD', notice: false })
const html = (language: Language, shown: SignalsDayView, today = false): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(SignalList, { view: shown, today })))

describe('the line on top', () => {
  it('his example\'s shape: the count, each outcome that occurs, how many he took — zero counts left out', () => {
    expect(daySummary(signals, history)).toEqual({ signals: 4, parts: [['TARGET', 1], ['STOP', 1], ['UNFILLED', 1], ['NOT_JUDGED', 1]], taken: 1 })
    expect(html('fa', view())).toContain('4 سیگنال · 1 تارگت · 1 استاپ · 1 پر نشد · 1 داوری نشده · گرفته‌شده 1')
    expect(html('en', view())).toContain('4 signals · 1 target · 1 stop · 1 unfilled · 1 not judged · taken 1')
  })

  it('today\'s open signals are counted as open; no taken, no «taken» part', () => {
    const open = ids.map((_, at) => line(at, { state: 'OPEN' }))
    expect(html('fa', view(open), true)).toContain('4 سیگنال · 4 باز</p>')
    expect(html('en', view([line(0, { state: 'OPEN' })], [signals[0] as Signal]), true)).toContain('1 signal · 1 open</p>') // one, not «1 signals»
  })
})

describe('a row', () => {
  it('the walk\'s word and R, what he did with his own R, the rule\'s day apart — in his words', () => {
    const markup = html('fa', view())
    expect(markup).toContain('تارگت <bdi class="tabular" dir="ltr">+2.20R</bdi>')
    expect(markup).toContain('گرفته‌شده <bdi class="tabular" dir="ltr">+1.92R</bdi>')
    expect(markup).toContain('استاپ <bdi class="tabular" dir="ltr">−1.00R</bdi>')
    expect(markup).toMatch(/title="معاملهٔ خود قانون هنوز باز بود" data-signal-day-rule="BUSY">مشغول</)
    expect(markup.match(/data-signal-day-rule=/g)).toHaveLength(1) // a day the rule took the signal says nothing of it
    expect(markup).toContain('رها شد')
    expect(markup).toContain('>پر نشد</span>') // no R on a limit that never filled
    expect(markup).toContain('نامعلوم')
    expect(markup).toContain('بدون کندل')
  })

  it('opens its levels on a press — drawn, hidden while folded', () => {
    const markup = html('en', view())
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(4)
    expect(markup).toMatch(/<div id="[^"]+" class="[^"]+" hidden="" data-signal-detail="true"><bdi class="tabular" dir="ltr">E1 4161.815 · SL 4155.245 · TP 4174.954<\/bdi><span>range<\/span>/)
    expect(markup).toContain('At 1 % of 10 000:')
  })

  it('his trade still open has no figure; a past day with none says so', () => {
    expect(html('fa', view([line(0, judged('TARGET', 220), 'TAKEN', { state: 'OPEN' })], [signals[0] as Signal]))).toContain('گرفته‌شده باز')
    expect(html('fa', view([], []))).toContain('در این روز سیگنال سایه‌ای نبود')
    expect(html('fa', view([], []), true)).toContain('امروز هنوز سیگنالی نیست')
  })
})

describe('the words\' rules', () => {
  it('R as the trade card prints it', () => {
    expect([signedR(220), signedR(-100), signedR(0), signedR(-5)]).toEqual(['+2.20R', '−1.00R', '0.00R', '−0.05R'])
  })

  it('a stop too far for the minimum lot is said; another scale or no instrument is «not judged»', () => {
    expect(verdictWord({ state: 'UNWALKABLE', reason: 'NO_SIZE' })).toEqual({ what: 'verdict', verdict: 'NO_SIZE' })
    expect(verdictWord({ state: 'UNWALKABLE', reason: 'OTHER_SCALE' })).toEqual({ what: 'verdict', verdict: 'NOT_JUDGED' })
    expect(verdictWord({ state: 'UNWALKABLE', reason: 'NO_INSTRUMENT' })).toEqual({ what: 'verdict', verdict: 'NOT_JUDGED' })
  })
})
