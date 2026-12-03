import { createElement, Fragment, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext, wordsFor } from '../../app/locale/useWords.ts'
import type { AccountChildCounts } from './api.ts'
import { DeleteCountLines } from './DeleteCountLines.tsx'
import { ACCOUNTS_WORDS } from './locale/index.ts'

/**
 * **What deleting an account says it takes** (CLAUDE.md rule 6) — static markup (D-034) of the dialog's count lines, owed
 * by data-integrity-reviewer's note 4 on CHART-1 commit 3: his chart levels (0089) are counted and said in their own
 * sentence (§157 row 36), and a journal of levels alone is not "only the account itself".
 *
 * Red-proofs, against this file alone: the levels' line taken out; the levels left out of the "anything at all" sum.
 */
const NONE: AccountChildCounts = {
  cards: 0, images: 0, reviews: 0, price_alerts: 0, contexts: 0, reminders: 0, tags: 0, revisions: 0, moods: 0, day_ends: 0, pauses: 0,
  chart_levels: 0, executor_orders: 0, settlements: 0, live_orders: 0, wait_tasks: 0, ai_days: 0, lessons: 0, routines: 0, tagged_lessons: 0,
}
/** A sentence of the locale as markup — the words carry their own emphasis (`strong`). */
const html = (words: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, words))
const textOf = (markup: string): string => markup.replace(/<[^>]+>/g, '')
const draw = (counts: AccountChildCounts): string =>
  renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(DeleteCountLines, { counts })))

describe('the account’s delete, its chart levels', () => {
  const fa = wordsFor(ACCOUNTS_WORDS, 'fa').delete

  it('says how many of his chart levels go with it, in their own line', () => {
    const markup = draw({ ...NONE, chart_levels: 3 })
    expect(markup).toContain(`data-delete-chart-levels="true">${html(fa.chartLevels(3))}<`)
    expect(textOf(html(fa.chartLevels(3)))).toBe('این کار 3 سطح چارت را هم حذف می‌کند.')
  })

  it('does not call an account of levels alone "only the account itself"', () => {
    expect(draw({ ...NONE, chart_levels: 3 })).not.toContain(html(fa.body(0, 0)))
    expect(draw(NONE)).toContain(html(fa.body(0, 0)))
  })

  it('draws no levels’ line when there is none', () => {
    expect(draw({ ...NONE, cards: 2 })).not.toContain('data-delete-chart-levels')
  })
})
