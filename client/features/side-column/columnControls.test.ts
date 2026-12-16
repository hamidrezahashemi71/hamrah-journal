import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ColumnHead } from './ColumnControls.tsx'
import { columnsPlan, type DayColumn } from './columns.ts'
import { DayColumnsContext, NO_DAY_COLUMNS } from './dayColumnsContext.ts'
import { COLUMN_WORDS } from './locale/index.ts'

/**
 * **A column's control, as markup** (COL-HIDE-1, D-1206; no DOM layer here, D-034): a button, named for a screen reader in
 * the language in force, saying the column is shown; the last column he left shown keeps its control, disabled by
 * `aria-disabled` (still in the Tab order); nothing offered, nothing drawn. The strips' names are the words below.
 */
const SIZES = { day: 600, room: 280, strip: 32 }
const head = (column: DayColumn, hidden: readonly DayColumn[], language: Language = 'en', offered = true): string => {
  const plan = offered ? columnsPlan(new Set(hidden), 1120, false, SIZES) : NO_DAY_COLUMNS.plan
  const element: ReactElement = createElement(DayColumnsContext, { value: { ...NO_DAY_COLUMNS, plan } }, createElement(ColumnHead, { column, place: 'row' }))
  return renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
}

describe('a column’s control', () => {
  it('is a button named for a screen reader, saying the column is shown', () => {
    const markup = head('day', [])
    expect(markup).toMatch(/^<button type="button"/)
    expect(markup).toContain('data-column-head="day"')
    expect(markup).toContain('aria-expanded="true"')
    expect(markup).toContain('aria-label="Hide this column"')
    expect(markup).not.toContain('aria-disabled')
    expect(head('day', [], 'fa')).toContain('aria-label="پنهان کردن این ستون"')
  })

  it('the last column he left shown: still a button in the Tab order, disabled by name', () => {
    const markup = head('side', ['clock', 'day'])
    expect(markup).toContain('aria-disabled="true"')
    expect(markup).not.toMatch(/\sdisabled(=|\s|>)/)
    expect(head('day', ['side'])).not.toContain('aria-disabled')
  })

  it('is not drawn where nothing is offered — a phone, another page', () => {
    expect(head('day', [], 'en', false)).toBe('')
  })

  it('a strip is named for its column, in both languages', () => {
    const [en, fa] = [COLUMN_WORDS.en, COLUMN_WORDS.fa]
    expect((['clock', 'day', 'side'] as const).map((column) => en.show(en.names[column]))).toEqual(['Show the clock column', 'Show the day column', 'Show the side column'])
    expect((['clock', 'day', 'side'] as const).map((column) => fa.show(fa.names[column]))).toEqual(['نمایش ستون ساعت', 'نمایش ستون روز', 'نمایش ستون کناری'])
  })
})
