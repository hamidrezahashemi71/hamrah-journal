import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { SearchAnswer, SearchItem } from '../../../shared/schemas/search.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { SearchResults } from './ResultGroups.tsx'

/**
 * **What a search answered, as markup** (SEARCH-1 commit 3, D9 · D11 · D13; D-1177; no DOM layer here, D-034): the count is
 * a `role="status"`, rows are links to their landing address, one `<mark>` per matched run, a group's heading by the
 * registry's name, the capped line past 30, nothing found said with what to try next — and no money anywhere.
 */
const item = (over: Partial<SearchItem> = {}): SearchItem => ({
  id: 'card-1', day: '2026-11-17', at: '2026-11-17T10:42:00+03:30', ref: 'P-942Y8', symbol: 'XAUUSD',
  text: 'entry by limit at M1 after the pullback', marks: [{ start: 9, end: 14 }, { start: 18, end: 20 }], tags: ['سر صبح'], exact: false, state: null, ...over,
})
const answer = (over: Partial<SearchAnswer> = {}): SearchAnswer => ({
  q: 'limit M1', groups: [{ of: 'card', kind: 'PLAN', total: 42, items: [item()] }, { of: 'lesson', kind: null, total: 1, items: [item({ id: 'lesson-1', day: null, at: null, ref: null, symbol: null, text: 'a lesson on #limit', marks: [], tags: [], state: 'DRAFT' })] }], ...over,
})
const html = (element: ReactElement, language: Language = 'en'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const results = (over: Partial<Parameters<typeof SearchResults>[0]> = {}, language: Language = 'en'): string => html(createElement(SearchResults, {
  answer: answer(), tooShort: false, error: null, place: { accountId: 'acc-1', today: '2026-12-07' }, veil: null, current: 0, onKeyDown: () => undefined, ref: null, ...over,
}), language)

/** The opening tags of the first row's meta line's own children — read by depth, as there is no DOM here (D-034). */
function metaChildren(markup: string): string[] {
  const from = markup.indexOf('>', markup.indexOf('data-search-meta')) + 1
  const children: string[] = []
  let depth = 0
  for (const [tag] of markup.slice(from).matchAll(/<\/?[a-z]+[^>]*>/g)) {
    if (tag.startsWith('</')) {
      if (depth === 0) break
      depth -= 1
    } else {
      if (depth === 0) children.push(tag)
      depth += 1
    }
  }
  return children
}

describe('a search’s answer', () => {
  it('says how many were found as a status — every group’s total, not the 30 drawn', () => {
    expect(results()).toMatch(/<p[^>]*role="status"[^>]*>43 found<\/p>/)
  })

  it('draws each row as a link to where it lands, one Tab stop for the list', () => {
    const markup = results()
    expect(markup).toContain('href="#/accounts/acc-1/2026-11?day=2026-11-17&amp;card=card-1"')
    expect(markup).toContain('href="#/lessons?lesson=lesson-1"')
    expect(markup.match(/tabindex="0"/g)).toHaveLength(1)
    expect(markup.match(/tabindex="-1"/g)).toHaveLength(1)
  })

  it('marks each matched run, and isolates the figures of the row’s line left to right', () => {
    const markup = results()
    expect(markup).toContain('<mark>limit</mark>')
    expect(markup).toContain('<mark>M1</mark>')
    expect(markup.match(/<mark>/g)).toHaveLength(2)
    expect(markup).toContain('<bdi dir="ltr">2026-11-17</bdi>')
    expect(markup).toContain('<bdi dir="ltr" data-search-time="true">10:42</bdi>')
    expect(markup).toContain('<bdi dir="ltr" data-search-ref="true">P-942Y8</bdi>')
    expect(markup).toContain('#سر صبح')
  })

  it('keeps the line’s «·» outside the isolates: every part of it a plain span of the line’s direction, in either language', () => {
    for (const language of ['en', 'fa'] as const) {
      const parts = metaChildren(results({}, language))
      expect(parts, language).toHaveLength(5) // the day, the time, the ref, the symbol, the one tag
      for (const part of parts) expect(part, language).toMatch(/^<span(?: data-search-day="true")?>$/)
    }
  })

  it('names a card group by the registry and says a lesson’s state in words', () => {
    const markup = results({}, 'fa')
    expect(markup).toMatch(/<h2[^>]*>پلن · <bdi dir="ltr">42<\/bdi><\/h2>/)
    expect(markup).toMatch(/<h2[^>]*>درس‌ها · <bdi dir="ltr">1<\/bdi><\/h2>/)
    expect(markup).toMatch(/data-search-state="true">پیش‌نویس</)
  })

  it('says a group was cut at its first 30', () => {
    expect(results()).toMatch(/data-search-capped="true">The first 1 of 42 — add a word to narrow it\.</)
  })

  it('under the simulator’s veil draws the played day’s word, never a date', () => {
    const markup = results({ veil: { day: '2026-03-13' } })
    expect(markup).toContain('Played day')
    expect(markup).not.toContain('2026-11-17')
    expect(markup).toContain('href="#/accounts/acc-1/played?card=card-1"')
  })

  it('found nothing: says so, with the words he typed and what to try next', () => {
    expect(results({ answer: answer({ q: 'zzz', groups: [] }) })).toMatch(/data-search-none="true">Nothing found for «<bdi dir="auto">zzz<\/bdi>»\. Try fewer words or another spelling\.</)
  })

  it('too few letters, or a failed read, said inline', () => {
    expect(results({ answer: null, tooShort: true })).toContain('Type at least 2 letters.')
    expect(results({ answer: null, error: 'not found' })).toMatch(/role="alert">Search failed: not found</)
  })

  it('carries no money: no figure the journal computes is drawn', () => {
    expect(results()).not.toMatch(/tabular|_minor|data-money/)
  })
})
