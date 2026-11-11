import * as Menu from '@radix-ui/react-dropdown-menu'
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import { ChartLinesMenuItem } from './ChartLinesMenuItem.tsx'
import { PLAN_LINES_WORDS } from './locale/index.ts'

/**
 * **«نمایش روی چارت» in the «…»** (PLAN-LINES-1, D-961): drawn on an open plan only (CardList's `recordsAs`), ticked as the
 * card's mark says, in his language's words. Static markup (D-034): the press itself is the route's test.
 */
const card = (show: 0 | 1): Card => ({ id: '11111111-1111-4111-8111-000000000001', show_on_chart: show }) as Card
const html = (element: ReactElement, language: Language = 'fa'): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(Menu.Root, { open: true }, createElement(Menu.Content, null, element))))

describe('«نمایش روی چارت»', () => {
  it('is drawn on an open plan, in his words, ticked as the mark says', () => {
    const on = html(createElement(ChartLinesMenuItem, { card: card(1), open: true }))
    expect(on).toContain(wordsFor(PLAN_LINES_WORDS, 'fa').show)
    expect(on).toContain('data-chart-lines="on"')
    expect(on).toContain('✓')
    const off = html(createElement(ChartLinesMenuItem, { card: card(0), open: true }), 'en')
    expect(off).toContain('Show on chart')
    expect(off).toContain('data-chart-lines="off"')
    expect(off).not.toContain('✓')
  })

  it('is not drawn on a plan that is not open — withdrawn, missed, filled', () => {
    expect(html(createElement(ChartLinesMenuItem, { card: card(1), open: false }))).not.toContain('data-chart-lines')
  })
})
