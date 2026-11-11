import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { DayWatchView, WatchFacts } from '../../../shared/watch/view.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { WatchLine } from './WatchLine.tsx'

/**
 * **The line under the day's date** (WATCH-1, D-955) — as markup (no DOM layer here, D-034): his four words, the broker
 * clock span isolated left to right, and nothing where nothing is judged.
 *
 * Red-proofs, each a mutation run against this file alone, each red: OPEN drawn as a line; the span not isolated
 * (`ltr(span)` → `span` in `fa.ts`). Today before its first read is OPEN by the server's rule now (`view.test.ts`, D-956).
 */
const facts = (over: Partial<WatchFacts> = {}): WatchFacts => ({
  state: 'FULL', from: '09:31', to: '15:10', detector_minutes: 282, detector_of: 282, proposal: true, clock_reads: 1, ...over,
})
const html = (watch: DayWatchView | null | undefined, language: Language = 'fa'): string =>
  // The CSS module's class is hashed per build; what is pinned is the element, its verdict and its words.
  renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(WatchLine, { watch }))).replace(/ class="[^"]*"/g, '')

describe('what the line says', () => {
  it('a watched day: «دیده‌بانی», the broker span left to right, the verdict', () => {
    expect(html(facts())).toBe('<p data-day-watch="FULL">دیده‌بانی: <bdi dir="ltr">09:31–15:10</bdi> · کامل</p>')
    expect(html(facts({ state: 'PARTIAL', detector_minutes: 120 }))).toContain('<bdi dir="ltr">09:31–15:10</bdi> · ناقص</p>')
  })

  it('a missed day: «دیده‌بانی: نبود», no span to name', () => {
    expect(html(facts({ state: 'NONE', from: null, to: null, detector_minutes: 0, proposal: false }))).toBe('<p data-day-watch="NONE">دیده‌بانی: نبود</p>')
  })

  it('in English too', () => {
    expect(html(facts(), 'en')).toBe('<p data-day-watch="FULL">Watch: <bdi dir="ltr">09:31–15:10</bdi> · full</p>')
  })

  it('today, while it is being watched, says how far it has come', () => {
    expect(html(facts({ state: 'PARTIAL', to: '11:02', detector_minutes: 31 }))).toContain('09:31–11:02</bdi> · ناقص')
  })
})

describe('where it says nothing', () => {
  it('OPEN — a weekend, a day before the first watched one, a day not over with no read; an account never watched; an older server', () => {
    expect(html({ state: 'OPEN' })).toBe('')
    expect(html(null)).toBe('')
    expect(html(undefined)).toBe('')
  })
})
