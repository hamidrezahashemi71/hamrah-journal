import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { TipFact } from '../../../shared/schemas/tips-fact.ts'
import type { ShownTip } from '../../../shared/tips/wire.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { LessonRow } from '../lessons/LessonRow.tsx'
import { LikedList } from './LikedTips.tsx'
import { ReviewTipLines, TipCountsLine } from './ReviewTips.tsx'
import { TipCard } from './TipCard.tsx'
import { TipSettingsForm } from './TipSettingsBlock.tsx'

/**
 * **A tip of the mentor, as markup** (MENTOR-1B; no DOM layer here, D-034): both variants say his lesson, its mentor and
 * kind, and offer his two answers by name; only the full one says why now and links to the library; an answered tip is
 * one line «✓ ثبت شد»; the day's liked tips read back exactly the liked ones; the frozen review block and «درس‌ها»'s
 * counts say what they hold — none as none.
 */
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const tip = (over: Partial<ShownTip> = {}): ShownTip => ({
  impression_id: '11111111-0000-4000-8000-000000000001', lesson_id: '00000000-0000-4000-8000-000000000002', text_fa: 'در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.',
  mentor: 'Jeff Holden (SMB)', source_kind: 'VIDEO', polarity: 'WEAKNESS', reason: 'PRE_SESSION', slot: 'TODAY_TOP',
  shown_at: '2026-11-03T09:30:00+03:30', response: null, card_id: null, ...over,
})

// DESK-NOTIFY-1B (D-1137): the rotation's window is a voice — its row's name, its speaker at the end, §150 row 11; no checkbox.
describe('Settings → «نکته‌ها»: the window’s speaker', () => {
  const form = (desktop: boolean): string => html(createElement(TipSettingsForm, { stored: { max_per_day: 3, repeat_gap_days: 7, window_seconds: 30, desktop } }))
  const speakerOf = (markup: string): string => /<button[^>]*data-voice="tips_desktop"[^>]*>/.exec(markup)?.[0] ?? ''

  it('on or off as stored, named by the row’s own words, and no checkbox for it', () => {
    expect(speakerOf(form(true))).toContain('aria-pressed="true"')
    expect(speakerOf(form(false))).toContain('aria-pressed="false"')
    expect(speakerOf(form(true))).toContain('aria-label="نکتهٔ منتور در پنجره‌ای در گوشهٔ صفحه"')
    expect(form(true)).toContain('>نکتهٔ منتور در پنجره‌ای در گوشهٔ صفحه</span>')
    expect(form(true)).not.toContain('type="checkbox"')
  })
})

describe('the tip card', () => {
  it('in full: his words, «mentor · kind», why now, his two answers by name, and the library', () => {
    const markup = html(createElement(TipCard, { tip: tip(), variant: 'full' }))
    expect(markup).toContain('data-variant="full"')
    expect(markup).toContain('aria-label="نکتهٔ منتور"')
    expect(markup).toContain('<p class="')
    expect(markup).toContain('dir="auto">در معاملهٔ باز، به سود و زیان لحظه‌ای نگاه نکن.</p>')
    expect(markup).toContain('<bdi dir="auto">Jeff Holden (SMB)</bdi> · ویدیو')
    expect(markup).toContain('چرا الان: شروع روز معاملاتی')
    expect(markup).toContain('aria-label="به‌دردبخور بود"')
    expect(markup).toContain('aria-label="الان نه"')
    expect(markup).toContain('href="#/lessons"')
  })

  it('compact: one quiet row — no why, no link', () => {
    const markup = html(createElement(TipCard, { tip: tip({ reason: 'AFTER_LOSS', slot: 'RESULT_MOOD' }), variant: 'compact' }), 'en')
    expect(markup).toContain('data-variant="compact"')
    expect(markup).not.toContain('Why now')
    expect(markup).not.toContain('href=')
    expect(markup).toContain('aria-label="Useful"')
    expect(markup).toContain('aria-label="Not now"')
  })

  it('answered: one line «✓ ثبت شد», and nothing to press', () => {
    const markup = html(createElement(TipCard, { tip: tip({ response: 'USEFUL' }), variant: 'full' }))
    expect(markup).toContain('data-tip-answered="USEFUL"')
    expect(markup).toContain('ثبت شد')
    expect(markup).not.toContain('<button')
  })
})

describe('the day’s useful tips beside the cards (SMB7 item 3)', () => {
  it('lists exactly the day’s liked tips, in order, with their mentor — not the unanswered, not «الان نه»', () => {
    const day = [
      tip({ response: 'USEFUL' }),
      tip({ impression_id: '11111111-0000-4000-8000-000000000003', text_fa: 'هنوز بی‌پاسخ.' }),
      tip({ impression_id: '11111111-0000-4000-8000-000000000004', text_fa: 'الان نه گفتم.', response: 'NOT_NOW' }),
      tip({ impression_id: '11111111-0000-4000-8000-000000000002', text_fa: 'صبر یعنی اطمینان.', response: 'USEFUL' }),
    ]
    const markup = html(createElement(LikedList, { tips: day }))
    expect(markup.match(/data-liked-tip=/g)).toHaveLength(2)
    expect(markup).not.toContain('هنوز بی‌پاسخ.')
    expect(markup).not.toContain('الان نه گفتم.')
    expect(markup.indexOf('در معاملهٔ باز')).toBeLessThan(markup.indexOf('صبر یعنی اطمینان.'))
  })

  it('says what to do while none is liked', () => {
    expect(html(createElement(LikedList, { tips: [tip()] }))).toContain('data-liked-tips-empty')
  })
})

describe('«نکته‌های امروز» in the review, and «درس‌ها»’s counts', () => {
  it('says each frozen tip with its time, mentor, why and answer — and none as none', () => {
    const facts: TipFact[] = [
      { text_fa: 'نفس، بعد تصمیم.', mentor: 'Steenbarger', reason: 'AFTER_LOSS', slot: 'RESULT_MOOD', shown_at: '2026-11-02T15:16:00+03:30', response: null },
      { text_fa: 'بگذار استاپ خودش مرا بیرون کند.', mentor: 'Jeff Holden (SMB)', reason: 'ROTATION', slot: 'TOAST', shown_at: '2026-11-02T15:05:00+03:30', response: 'USEFUL' },
    ]
    const markup = html(createElement(ReviewTipLines, { tips: facts }))
    expect(markup).toContain('15:16')
    expect(markup).toContain('Steenbarger · بعد از ضرر · بی‌پاسخ')
    expect(markup).toContain('Jeff Holden (SMB) · نکتهٔ منتور · به‌دردبخور بود')
    expect(html(createElement(ReviewTipLines, { tips: [] }))).toBe('آن روز نکته‌ای نشان داده نشد.')
  })

  it('says the week’s counts, the wait for T2 while it waits, and a row’s own counts', () => {
    const counts = { week: { from: '2026-11-02', shown: 4, useful: 2, not_now: 1 }, lessons: {}, waiting_for_first: true }
    const markup = html(createElement(TipCountsLine, { counts }))
    expect(markup).toContain('این هفته: 4 نکته · 2 به‌دردبخور · 1 الان نه')
    expect(markup).toContain('data-tips-waiting')
    expect(html(createElement(TipCountsLine, { counts: { ...counts, waiting_for_first: false } }))).not.toContain('data-tips-waiting')
    const row = html(createElement('ul', null, createElement(LessonRow, {
      lesson: {
        id: '00000000-0000-4000-8000-000000000002', account_id: null, text_fa: 'صبر.', detail_fa: null, source_kind: 'VIDEO', mentor: 'Jeff Holden (SMB)',
        source_ref: null, from_card_id: null, from_day_review: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
        created_at: '2026-11-03T09:00:00+03:30', updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null,
      },
      busy: false, shown: { shown: 3, useful: 1 }, onEdit: () => undefined, onStatus: () => undefined,
    })))
    expect(row).toContain('3 بار · 1 به‌دردبخور')
  })
})
