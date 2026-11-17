import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { ChartLinesToggle } from './ChartLinesToggle.tsx'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت» beside the ★** (PLAN-LINES-1, D-961; an icon since UX-10A item 9, D-1015): drawn on an open plan only
 * (CardList's `recordsAs`), pressed as the card's mark says, named in his language's words. Static markup (D-034): the
 * press itself is the route's test. Red-proof, against this file alone: `aria-pressed` read from the opposite of the mark —
 * the first case red.
 */
const card = (show: 0 | 1): Card => ({ id: '11111111-1111-4111-8111-000000000001', show_on_chart: show }) as Card
const html = (element: ReactElement, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))

describe('«نمایش روی چارت»', () => {
  it('is drawn on an open plan, named in his words, pressed as the mark says', () => {
    const on = html(createElement(ChartLinesToggle, { card: card(1), open: true }))
    expect(on).toContain(`aria-label="${wordsFor(PLAN_LINES_WORDS, 'fa').show}"`)
    expect(on).toContain('data-chart-lines="on"')
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('data-icon="chart"')
    const off = html(createElement(ChartLinesToggle, { card: card(0), open: true }), 'en')
    expect(off).toContain('aria-label="Show on chart"')
    expect(off).toContain('data-chart-lines="off"')
    expect(off).toContain('aria-pressed="false"')
  })

  it('is not drawn on a plan that is not open — withdrawn, missed, filled', () => {
    expect(html(createElement(ChartLinesToggle, { card: card(1), open: false }))).toBe('')
  })
})
