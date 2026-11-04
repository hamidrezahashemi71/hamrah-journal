import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { LanguageContext } from '../../app/locale/useWords.ts'
import { dayMistakesOf } from './dayMistakes.ts'
import { MistakeList } from './MistakesBox.tsx'

/**
 * **«اشتباه‌های این روز»** (SMB7-A, D-928): the box exists only for a trade that carries one of Holden's seven — a tag
 * outside them, or none, draws nothing — and each tagged trade is one row, its tags large. No DOM layer (D-034).
 *
 * Red-proofs, each run against this file alone: `core` not read (every tag listed); a card's tags in its own order, not
 * the registry's — each turned a case below red.
 */
const card = (id: string, tags: readonly string[] | null, more: { occurred_at?: string; direction?: 'LONG' | 'SHORT' | null } = {}) => ({
  id, mistake_tags: tags, occurred_at: more.occurred_at ?? '2026-11-03T10:42:00+03:30', direction: more.direction ?? 'LONG', symbol: 'XAUUSD',
})

describe('dayMistakesOf', () => {
  it('nothing — so no box — on a day with no tag, or only tags outside the seven', () => {
    expect(dayMistakesOf([card('a', null), card('b', ['REVENGE', 'OVERSIZED'])])).toEqual([])
  })

  it('one row per trade carrying a core tag, its core tags in the registry’s order, in the day’s order', () => {
    expect(dayMistakesOf([card('a', ['EXITED_EARLY', 'REVENGE', 'CHASED']), card('b', null), card('c', ['MOVED_STOP'], { direction: 'SHORT' })])).toEqual([
      { card_id: 'a', occurred_at: '2026-11-03T10:42:00+03:30', direction: 'LONG', symbol: 'XAUUSD', tags: ['CHASED', 'EXITED_EARLY'] },
      { card_id: 'c', occurred_at: '2026-11-03T10:42:00+03:30', direction: 'SHORT', symbol: 'XAUUSD', tags: ['MOVED_STOP'] },
    ])
  })
})

describe('the box’s list', () => {
  it('says each trade’s time, side and symbol, and its tags with ⚠ in the review’s own words', () => {
    const rows = dayMistakesOf([card('a', ['CHASED', 'EXITED_EARLY'])])
    const markup = renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, createElement(MistakeList, { rows, onGo: () => undefined })))
    expect(markup).toContain('data-mistakes-row="a"')
    expect(markup).toContain('<bdi dir="ltr" class="tabular">10:42</bdi>')
    expect(markup).toContain('<span>خرید</span>')
    expect(markup).toContain('<bdi dir="ltr">XAUUSD</bdi>')
    expect(markup).toContain('data-mistakes-tag="CHASED"')
    expect(markup).toContain('<span aria-hidden="true">⚠</span> ورود با تعقیب قیمت')
    expect(markup).toContain('<span aria-hidden="true">⚠</span> خروج زودهنگام')
    expect(markup).toContain('title="رفتن به معاملهٔ 10:42"')
  })
})
