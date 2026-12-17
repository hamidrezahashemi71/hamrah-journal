import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../../app/language.ts'
import { LanguageContext } from '../../../app/locale/useWords.ts'
import type { SymbolRow } from './symbolRiskRows.ts'
import { SymbolRiskRows } from './SymbolRiskRows.tsx'

/**
 * «ریسک هر نماد» as drawn (RISK-FRAME-1, D-1207; FARSI §177 rows 1–6 approved, 6a proposed) — static markup (D-034): the
 * title and its (i), each symbol left to right over its two boxes, the account's limit as the risk box's placeholder, the
 * caution above the account's limit, the error above the day's cap, and the root-cause line where there is no row. The
 * figures are test numbers, not his (C14).
 */
const NONE = { risk_per_trade_bp: null, day_loss_max_bp: null }
const html = (rows: readonly SymbolRow[], language: Language = 'fa', accountBp: number | null = 200): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language },
    createElement(SymbolRiskRows, { rows, accountBp, onType: () => undefined, children: createElement('p', { 'data-cause': '' }, 'no instrument') }) as ReactElement))
const row = (symbol: string, perTrade: string, dayCap: string): SymbolRow => ({ symbol, stored: NONE, texts: { perTrade, dayCap } })

describe('«ریسک هر نماد»', () => {
  it('says its title and its two boxes per symbol, the symbol left to right', () => {
    const fa = html([row('XAUUSD', '', ''), row('US500', '0.50', '1.00')])
    expect(fa).toContain('ریسک هر نماد')
    expect(fa.match(/ریسک هر معامله \(%\)/g)).toHaveLength(2)
    expect(fa.match(/سقف ضرر روزانه \(%\)/g)).toHaveLength(2)
    expect(fa).toContain('<bdi dir="ltr"')
    expect(fa).toMatch(/data-symbol-risk-row="XAUUSD"[\s\S]*data-symbol-risk-row="US500"/)
    expect(html([row('XAUUSD', '', '')], 'en')).toMatch(/Risk per symbol[\s\S]*Risk per trade \(%\)[\s\S]*Daily loss cap \(%\)/)
  })

  it('shows the account’s limit where the risk box is empty, and «—» for no cap', () => {
    const drawn = html([row('XAUUSD', '', '')])
    expect(drawn).toContain('placeholder="2.00"')
    expect(drawn).toContain('placeholder="—"')
    expect(html([row('XAUUSD', '', '')], 'fa', null)).toContain('placeholder=""')
  })

  it('cautions a risk above the account’s limit, in one line, and says nothing at the limit', () => {
    expect(html([row('XAUUSD', '2.5', '')])).toMatch(/بیشتر از سقف حساب \(<bdi dir="ltr">2 %<\/bdi>\) — سقف حساب اجرا می‌شود/)
    expect(html([row('XAUUSD', '2.5', '')], 'en')).toContain('Above the account&#x27;s <bdi dir="ltr">2 %</bdi> — the account&#x27;s applies')
    expect(html([row('XAUUSD', '2', '')])).not.toContain('سقف حساب اجرا می‌شود')
  })

  it('makes a risk above the day’s cap the risk box’s error, and a box that is not a percentage its own', () => {
    expect(html([row('XAUUSD', '1.5', '1')])).toMatch(/role="alert"[^>]*>ریسک هر معامله از سقف روزانه بیشتر است/)
    expect(html([row('XAUUSD', '1', 'x')])).toMatch(/role="alert"[^>]*>درصدی بین 0.01 و 100.00 وارد کنید، مثلاً 1.00 — یا خالی بگذارید./)
  })

  it('draws the root-cause line, and no box, where the account defines no instrument', () => {
    const drawn = html([])
    expect(drawn).toContain('data-cause')
    expect(drawn).toContain('ریسک هر نماد')
    expect(drawn).not.toContain('data-symbol-risk-row')
  })
})
