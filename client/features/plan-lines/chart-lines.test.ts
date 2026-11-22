import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { ALL_LINES, type ChartLines } from '../../../shared/schemas/plan-chart-lines.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { ChartLinesToggle } from './ChartLinesToggle.tsx'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت» beside the ★** (PLAN-LINES-1, D-961; an icon since UX-10A item 9, D-1015): drawn on an open plan only
 * (CardList's `recordsAs`), pressed as the card's mark says, named in his language's words — and since UX-11 item 3
 * (D-1067) **partly** (`aria-pressed="mixed"`) while a line the plan has is switched off, its tooltip naming the lines
 * drawn. Static markup (D-034): the press itself is the route's test. Red-proofs, against this file alone: `aria-pressed`
 * read from the opposite of the mark — the first case red; partly judged on the three booleans alone (no plan's prices)
 * — the third case red.
 */
const card = (show: 0 | 1, over: Partial<Card> = {}): Card =>
  ({ id: '11111111-1111-4111-8111-000000000001', show_on_chart: show, entry_price_scaled: 410_705, stop_price_scaled: 410_000, target_price_scaled: 412_110, body: '', ...over }) as Card
const html = (element: ReactElement, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const toggle = (of: Card, lines: ChartLines = ALL_LINES, open = true): ReactElement => createElement(ChartLinesToggle, { card: of, open, lines })

describe('«نمایش روی چارت»', () => {
  it('is drawn on an open plan, named in his words, pressed as the mark says', () => {
    const on = html(toggle(card(1)))
    expect(on).toContain(`aria-label="${wordsFor(PLAN_LINES_WORDS, 'fa').show}"`)
    expect(on).toContain('data-chart-lines="on"')
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('data-icon="chart"')
    const off = html(toggle(card(0)), 'en')
    expect(off).toContain('aria-label="Show on chart"')
    expect(off).toContain('data-chart-lines="off"')
    expect(off).toContain('aria-pressed="false"')
  })

  it('is not drawn on a plan that is not open — withdrawn, missed, filled', () => {
    expect(html(toggle(card(1), ALL_LINES, false))).toBe('')
  })

  it('reads partly — mixed — while a line the plan has is switched off; off whatever its lines while the plan is off', () => {
    const partly = html(toggle(card(1), { entry: true, stop: false, target: true }), 'en')
    expect(partly).toContain('data-chart-lines="partly"')
    expect(partly).toContain('aria-pressed="mixed"')
    expect(html(toggle(card(0), { entry: true, stop: false, target: true }))).toContain('data-chart-lines="off"')
    // A line the plan has no price for, switched off: nothing of it was drawn — still on.
    expect(html(toggle(card(1, { target_price_scaled: null }), { entry: true, stop: true, target: false }))).toContain('data-chart-lines="on"')
    // A prep plan's ≈ stop switched off: partly.
    const prep = card(1, { entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, body: 'ورود ≈ 4107.05\nاستاپ ≈ 4111.32' })
    expect(html(toggle(prep, { entry: true, stop: false, target: true }))).toContain('data-chart-lines="partly"')
  })
})
