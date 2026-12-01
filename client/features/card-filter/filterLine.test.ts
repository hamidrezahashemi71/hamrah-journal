import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Tag } from '../../../shared/schemas/tag.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { EMPTY_FILTER, type CardFilter, type FilteredDay } from './filter.ts'
import { filterNames, opensOnTags } from './filterLine.ts'
import { FilterLine } from './FilterLine.tsx'

/**
 * **What a filtered day says it is filtered by** (UX-12 item 9, D-1110): the names in the strip's order whatever order he chose
 * them in, the count of `filterDay`, and nothing at all while the filter is off. Red-proofs, this file alone: the tags before
 * the kinds (the order red); the kinds in the order he ticked them (the same); an archived tag left out (the second red).
 */
const tag = (id: string, name: string, archived = false): Tag => ({ id, name, emoji: null, colour: 'jade', archived_at: archived ? '2026-11-01T10:00:00.000Z' : null }) as unknown as Tag
const TAGS = [tag('b', 'breakout'), tag('t', 'trend'), tag('old', 'mistake', true)]
const WORDS = { openPlans: 'Open plans', starred: 'Starred', untagged: 'No tag' }
const f = (over: Partial<CardFilter>): CardFilter => ({ ...EMPTY_FILTER, ...over })
const names = (filter: CardFilter): string[] => filterNames(filter, TAGS, WORDS, (kind) => kind)

describe('the names of a filter', () => {
  it('are in the strip’s order, whatever order he chose them in', () => {
    const all = f({ untagged: true, tags: ['t', 'b'], starred: true, openPlans: true, kinds: ['NOTE', 'ANALYSIS', 'PLAN'] })
    expect(names(all)).toEqual(['ANALYSIS', 'PLAN', 'NOTE', 'Open plans', 'Starred', 'breakout', 'trend', 'No tag'])
  })

  it('name a tag he has archived since, and none that is gone', () => {
    expect(names(f({ tags: ['old', 'gone'] }))).toEqual(['mistake'])
  })

  it('are none while the filter is off', () => {
    expect(names(EMPTY_FILTER)).toEqual([])
  })
})

describe('the strip’s tags', () => {
  it('are shown as it opens only when one of them is chosen', () => {
    expect(opensOnTags(EMPTY_FILTER)).toBe(false)
    expect(opensOnTags(f({ kinds: ['PLAN'], openPlans: true, starred: true }))).toBe(false)
    expect(opensOnTags(f({ tags: ['b'] }))).toBe(true)
    expect(opensOnTags(f({ untagged: true }))).toBe(true)
  })
})

describe('the line', () => {
  const NAMES: Readonly<Record<string, string>> = { PLAN: 'پلن' }
  const day = { shown: [{ card: { id: 'a' }, kept: false }], total: 14 } as unknown as FilteredDay
  const line = (filter: CardFilter, read: FilteredDay | null = day, language: Language = 'fa'): string =>
    renderToStaticMarkup(createElement(LanguageContext, { value: language }, createElement(FilterLine, { filter, tags: TAGS, day: read, nameOf: (kind) => NAMES[kind] ?? kind, onClear: () => undefined })))
  const textOf = (markup: string): string => markup.replaceAll(/<[^>]+>/g, '')

  it('says the names, «N از M» and the press that clears', () => {
    const markup = line(f({ kinds: ['PLAN'], openPlans: true, tags: ['b'] }))
    expect(textOf(markup)).toContain('فیلتر: پلن · پلن‌های فعال · breakout')
    expect(markup).toContain('>1 از 14<')
    expect(markup).toContain('aria-label="پاک کردن فیلتر"')
    expect(textOf(line(f({ starred: true }), day, 'en'))).toContain('Filtered: Starred')
  })

  it('keeps its words while the day is not here yet — and says no count for it', () => {
    const markup = line(f({ starred: true }), null)
    expect(textOf(markup)).toContain('فیلتر: ستاره‌دار')
    expect(markup).not.toContain('data-filter-count')
  })
})
