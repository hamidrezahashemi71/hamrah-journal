import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Signal, SignalsRangeView } from '../../../shared/schemas/signal.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { csvSaidOf, ShadowSignalsView, type CsvSaid } from './ShadowSignalsSection.tsx'

/** «آمار» → «سیگنال‌های سایه» (SIG-HIST-1 item 4, D-1076): absent with no signal, the range's line, the CSV's answer. */
const signal: Signal = {
  id: 'b8a5f2a6-0e3c-4c51-9a1f-5d7d3c0e9a11', account_id: '2f1a8e0e-a0d6-4ac3-b644-9d4e072fb803', symbol: 'XAUUSD',
  signal_time: Date.UTC(2026, 10, 18, 10, 51) / 1000, broker_day: '2026-11-18', side: 'LONG',
  e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 120,
  context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-18T11:23:05+03:30',
}
const range = (signals: Signal[]): SignalsRangeView => ({
  from: '2026-11-16', to: '2026-11-20', signals, currency: 'USD',
  history: signals.map((one) => ({ signal_id: one.id, verdict: { state: 'JUDGED', outcome: 'TARGET', day_rule: 'TAKEN', net_minor: 22_044, r_hundredths: 220 }, action: 'LET_PASS', plan_card_id: null, trade_card_id: null, real: { state: 'NONE' } })),
})
const html = (language: Language, view: SignalsRangeView | null, said: CsvSaid | null = null, error: string | null = null): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(ShadowSignalsView, { view, error, busy: false, said, onSave: () => undefined })))

describe('the section', () => {
  it('is absent when the range holds no signal — a raw core\'s «آمار» as it was — and while it reads', () => {
    expect(html('fa', range([]))).toBe('')
    expect(html('fa', null)).toBe('')
  })

  it('says the range in the day\'s own line, and offers one CSV', () => {
    const markup = html('fa', range([signal]))
    expect(markup).toContain('سیگنال‌های سایه</h2>')
    expect(markup).toContain('1 سیگنال · 1 تارگت')
    expect(markup.match(/data-shadow-csv="true"/g)).toHaveLength(1)
    expect(markup).toContain('ذخیرهٔ CSV')
  })

  it.each([
    [{ ok: true, folder: 'D:\\exports\\shadow-signals-his-2026-11-20', rows: { shadow_signals: 1 } }, 'written', 'Saved in <bdi dir="ltr">D:\\exports\\shadow-signals-his-2026-11-20</bdi>'],
    [{ ok: false, picked: false }, 'not-written', 'No folder chosen — nothing was written.'],
    [{ ok: false, picked: true, error: 'refused: inside the journal' }, 'not-written', 'Not saved: refused: inside the journal'],
  ] as const)('the press\'s answer stays as a line: %j', (answer, state, text) => {
    const markup = html('en', range([signal]), csvSaidOf(answer))
    expect(markup).toContain(`data-shadow-csv-answer="${state}">${text}</p>`)
  })

  it('a read that failed is said', () => {
    expect(html('en', null, null, 'network')).toContain('The shadow signals were not read: network')
  })
})
