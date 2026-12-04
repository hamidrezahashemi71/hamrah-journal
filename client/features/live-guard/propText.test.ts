import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { PropFigures } from '../../../shared/live-guard/prop.ts'
import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { alertNotes, alertText } from './alertText.ts'
import { textOfNode } from './collapse.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'
import { propStripText } from './propText.ts'

/**
 * **R27, R28, R15's prop note and the strip's prop line, in words** (PROP-1, §77). The figures are the ones the engine's
 * own tests store (`shared/live-guard/r27-r28-prop.test.ts`). Percentages are tenths of the basis, rounded up — 159.80
 * of 10,000.00 is 1.598 %, said 1.6 — and Latin, in both languages.
 */
const en = wordsFor(LIVE_GUARD_WORDS, 'en')
const fa = wordsFor(LIVE_GUARD_WORDS, 'fa')

const alert = (rule: string, measured: Measured): AlertEvent => ({
  id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', account_id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', rule, level: 2, subject: '', step: 0,
  broker_day: '2026-10-12', broker_time: '2026-10-12T12:00:00', day: '2026-10-12', occurred_at: '2026-10-12T12:30:00+03:30', measured,
})
const LIMIT = { limit_bp: 200, limit_minor: 20_000, basis: 'balance_sod', basis_minor: 1_000_000 }
const said = (rule: string, measured: Measured, words = en) => textOfNode(alertText(alert(rule, measured), words, 'USD'))
/** The isolates Farsi wraps a figure in, taken out so the words read plainly. */
const plain = (text: string): string => text.replace(/[⁦-⁩]/g, '')

describe('R27 and R28 as sentences', () => {
  it('say the state each moved to, with the figure, the limit and the positions', () => {
    expect(said('R27', { state: 'warn', open_risk_minor: 15_980, tickets: '386788801+386788802', ...LIMIT }))
      .toBe('Open risk reached 80% of its limit: 1.6% of 2% — positions 386788801 · 386788802.')
    expect(said('R27', { state: 'breach', open_risk_minor: 20_000, tickets: '386788801', ...LIMIT })).toBe('Open risk is over its limit: 2.0% of 2% — positions 386788801.')
    expect(said('R27', { state: 'ok', open_risk_minor: 14_000, tickets: '', ...LIMIT })).toBe('Open risk is back under 75% of its limit: 1.4% of 2%.')
    expect(said('R27', { state: 'unknown', reason: 'no-stop', tickets: '386788801', ...LIMIT })).toBe('Open risk is unknown — a position has no stop: 386788801.')
    expect(said('R28', { state: 'warn', floating_loss_minor: 16_000, tickets: '386788801', ...LIMIT }))
      .toBe('Floating loss reached 80% of its limit: −1.6% of 2% — positions 386788801.')
  })

  it('in Farsi, with the figures Latin', () => {
    expect(plain(said('R27', { state: 'warn', open_risk_minor: 16_000, tickets: '386788801', ...LIMIT }, fa))).toBe('ریسک باز به 80 % حد رسید: 1.6 % از 2 % — پوزیشن‌ها 386788801')
    expect(plain(said('R28', { state: 'breach', floating_loss_minor: 21_000, tickets: '386788801', ...LIMIT }, fa))).toBe('ضرر شناور از حد گذشت: −2.1 % از 2 % — پوزیشن‌ها 386788801')
    expect(plain(said('R27', { state: 'unknown', reason: 'no-stop', tickets: '386788801', ...LIMIT }, fa))).toBe('ریسک باز نامعلوم — پوزیشن بدون حد ضرر: 386788801')
  })

  it('prints a figure the row does not hold as ?, never as a zero', () => {
    expect(said('R27', { state: 'warn' })).toBe('Open risk reached 80% of its limit: ?% of ?% — positions ?.')
  })
})

describe('R15 with the prop limits', () => {
  it('says the day’s limits and their basis as its note — and a day with no budget says so instead of a ? budget', () => {
    const measured = { balance_at_day_start_minor: 1_000_000, prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'balance_sod' }
    expect(said('R15', measured)).toBe('Today: the prop limits.')
    expect(alertNotes(alert('R15', measured), en, 'USD').map(textOfNode)).toEqual(['Open risk limit 2% · floating loss limit 1.5% (of the day’s start balance).'])
    expect(plain(textOfNode(alertNotes(alert('R15', measured), fa, 'USD')[0]))).toBe('حد ریسک باز 2 % · حد ضرر شناور 1.5 % (از بالانس شروع روز).')
    // GUARD-BOX-1 C1 (D-1139): each limit its own isolate in what is drawn — bare, its % stood on the number's left.
    const html = renderToStaticMarkup(createElement('p', null, alertNotes(alert('R15', measured), fa, 'USD')[0]))
    expect(html).toContain('حد ریسک باز <bdi dir="ltr">2 %</bdi>')
    expect(html).toContain('حد ضرر شناور <bdi dir="ltr">1.5 %</bdi>')
    expect(said('R15', { budget_minor: 200_000, ...measured })).toBe('Today: daily risk budget 2,000.00 USD.')
  })
})

describe('the strip’s prop line', () => {
  const prop = (over: Partial<PropFigures> = {}): PropFigures => ({
    basis: 'balance_sod', basis_minor: 1_000_000, floating_minor: -4_000,
    open_risk: { limit_bp: 200, limit_minor: 20_000, used: { state: 'known', open_risk_minor: 12_000 } },
    floating: { limit_bp: 200, limit_minor: 20_000, loss_minor: 4_000 },
    ...over,
  })
  const line = (figures: PropFigures | null, words = en): string | null => {
    const parts = propStripText(figures, words)
    return parts === null ? null : plain(parts.map(textOfNode).join(' · '))
  }

  it('reads his own example, in Farsi and in English', () => {
    expect(line(prop(), fa)).toBe('ریسک باز 1.2 % از 2 % · شناور −0.4 % از 2 %')
    expect(line(prop())).toBe('Open risk 1.2% of 2% · floating −0.4% of 2%')
  })

  it('says «نامعلوم» for an open risk it cannot know, a floating profit with its plus, and only the limits that are set', () => {
    expect(line(prop({ open_risk: { limit_bp: 200, limit_minor: 20_000, used: { state: 'unknown', reason: 'no-stop' } }, floating: null }), fa)).toBe('ریسک باز نامعلوم')
    expect(line(prop({ open_risk: null, floating_minor: 3_000 }), fa)).toBe('شناور +0.3 % از 2 %')
  })

  it('draws nothing when both limits are off, or nothing was measured', () => {
    expect(line(prop({ open_risk: null, floating: null }))).toBeNull()
    expect(line(null)).toBeNull()
  })
})
