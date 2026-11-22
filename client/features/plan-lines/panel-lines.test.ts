import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { ALL_LINES, type ChartLines, type OpenPlan } from '../../../shared/schemas/plan-chart-lines.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { PanelLines } from './PanelLines.tsx'

/**
 * **A plan's line switches in «پنل پلن‌ها»** (UX-11 item 3, D-1067) — one row under its figures, left to right in
 * MetaTrader's order: «چارت», then a switch for each line the plan has, pressed while that line is on the chart, «—» for
 * one with no price. Static markup (D-034): the press and the window are `e2e/plan-pin.spec.ts`'s. Red-proof, against
 * this file alone: `aria-pressed` read from the stored switch alone — the plan off the chart shows its lines pressed,
 * the second case red.
 */
const plan = (show: 0 | 1, lines: ChartLines = ALL_LINES, over: Partial<Card> = {}): OpenPlan =>
  ({ id: '11111111-1111-4111-8111-000000000001', show_on_chart: show, entry_price_scaled: 410_705, stop_price_scaled: 410_000, target_price_scaled: 412_110, body: '', ...over, chart_lines: lines }) as OpenPlan
const html = (of: OpenPlan, language: Language = 'en'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(PanelLines, { plan: of })))
const pressedOf = (markup: string): Record<string, string> =>
  Object.fromEntries([...markup.matchAll(/aria-pressed="(true|false)"[^>]*data-pin-line="(\w+)"/g)].map((match) => [match[2] ?? '', match[1] ?? '']))

describe('the panel’s line switches', () => {
  it('one row, left to right, named in words: «Chart», then entry, stop and target, pressed while drawn', () => {
    const markup = html(plan(1, { entry: true, stop: false, target: true }))
    expect(markup).toContain('dir="ltr" role="group" aria-label="Lines on the chart"')
    expect(markup.indexOf('Chart<')).toBeLessThan(markup.indexOf('data-pin-line="entry"'))
    expect(markup.indexOf('data-pin-line="entry"')).toBeLessThan(markup.indexOf('data-pin-line="stop"'))
    expect(markup.indexOf('data-pin-line="stop"')).toBeLessThan(markup.indexOf('data-pin-line="target"'))
    expect(pressedOf(markup)).toEqual({ entry: 'true', stop: 'false', target: 'true' })
    expect(markup).toContain('aria-label="Stop line on the chart"')
    expect(markup).not.toContain('role="alert"')
  })

  it('a plan off the chart: every switch unpressed, whatever its lines', () => {
    expect(pressedOf(html(plan(0, ALL_LINES)))).toEqual({ entry: 'false', stop: 'false', target: 'false' })
  })

  it('a line with no price is «—», no switch — a prep plan’s ≈ entry and stop are switches', () => {
    const noTarget = html(plan(1, ALL_LINES, { target_price_scaled: null }))
    expect(pressedOf(noTarget)).toEqual({ entry: 'true', stop: 'true' })
    expect(noTarget).toMatch(/data-pin-line="target" data-empty="true">—</)
    const prep = html(plan(1, ALL_LINES, { entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, body: 'ورود ≈ 4107.05\nاستاپ ≈ 4111.32' }), 'fa')
    expect(pressedOf(prep)).toEqual({ entry: 'true', stop: 'true' })
    expect(prep).toContain('چارت')
  })
})
