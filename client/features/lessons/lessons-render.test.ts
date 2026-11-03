import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Lesson } from '../../../shared/schemas/lesson.ts'
import type { Language } from '../../app/language.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { ImportLines } from './ImportDialog.tsx'
import { LessonRow } from './LessonRow.tsx'
import { SEED_COUNT, SEED_FILES } from './seeds.ts'

/**
 * **A lesson's row and an import's result, as markup** (MENTOR-1A, D-918; no DOM layer here, D-034): every state in
 * words (law 1) — a draft's status, strength or weakness, ★ — the two one-press actions on a draft and on nothing else,
 * a trigger by the registry's name, a link only for a web address; and an import's refusal line by line, its skips by
 * file. The bundled seeds ride in the bundle whole.
 */
const html = (element: ReactElement, language: Language = 'fa'): string => renderToStaticMarkup(createElement(LanguageContext, { value: language }, element))
const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: '00000000-0000-4000-8000-000000000001', account_id: null, text_fa: 'صبر یعنی اطمینان از اینکه فرصت بعدی وجود دارد.', detail_fa: null,
  source_kind: 'VIDEO', mentor: 'Jeff Holden (SMB)', source_ref: 'MENTOR_NOTES_SMB_7mistakes.md · T5 · HOLD', from_card_id: null, from_day_review: null,
  triggers: ['AFTER_LOSS'], polarity: 'STRENGTH', pinned: false, status: 'DRAFT', created_at: '2026-11-03T09:00:00+03:30',
  updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null, ...over,
})
const row = (over: Partial<Lesson> = {}, language: Language = 'fa'): string =>
  html(createElement('ul', null, createElement(LessonRow, { lesson: lesson(over), busy: false, onEdit: () => undefined, onStatus: () => undefined })), language)

describe('a lesson’s row', () => {
  it('says a draft’s state, its kind of lesson and its trigger in words, and offers «فعال کردن» and «بایگانی»', () => {
    const markup = row()
    expect(markup).toContain('data-lesson-status="DRAFT"')
    expect(markup).toMatch(/data-lesson-state="true">پیش‌نویس</)
    expect(markup).toMatch(/data-lesson-polarity="STRENGTH">نقطهٔ قوت</)
    expect(markup).toMatch(/data-lesson-trigger-chip="AFTER_LOSS">بعد از ضرر</)
    expect(markup).toMatch(/<bdi dir="auto">Jeff Holden \(SMB\)<\/bdi> · ویدیو/)
    expect(markup).toContain('data-lesson-activate="true"')
    expect(markup).toContain('data-lesson-archive="true"')
    expect(markup).toContain('data-lesson-edit="true"')
    expect(markup).not.toContain('<a ')
  })

  it('offers no status press on an active or an archived lesson, and names neither state but the archived', () => {
    const active = row({ status: 'ACTIVE' })
    expect(active).not.toContain('data-lesson-state')
    expect(active).not.toContain('data-lesson-activate')
    expect(active).not.toContain('data-lesson-archive')
    const archived = row({ status: 'ARCHIVED' })
    expect(archived).toMatch(/data-lesson-state="true">بایگانی</)
    expect(archived).not.toContain('data-lesson-activate')
  })

  it('marks a pinned lesson with ★ and its word, says where a promoted one came from, and links a web address only', () => {
    const markup = row({ pinned: true, from_day_review: '2026-10-20', source_ref: 'https://example.com/smb' }, 'en')
    expect(markup).toMatch(/data-lesson-pinned-mark="true">★ Pinned</)
    expect(markup).toContain('From the review of <bdi dir="ltr">2026-10-20</bdi>')
    expect(markup).toContain('<a class=')
    expect(markup).toContain('href="https://example.com/smb"')
    expect(row({ from_card_id: '00000000-0000-4000-8000-000000000009' })).toContain('data-lesson-from-card="true">از کارت<')
  })
})

describe('an import’s result, on the page', () => {
  it('lists each refused line with its file and line, the code isolated, and nothing else', () => {
    const markup = html(createElement(ImportLines, {
      outcome: { result: 'refused', errors: [
        { file: 'mine.md', line: 5, code: 'UNKNOWN_TRIGGER', key: 'triggers', value: 'BOGUS' },
        { file: 'mine.md', line: 0, code: 'NO_LESSONS', key: '', value: '' },
      ] },
    }))
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('چیزی وارد نشد')
    expect(markup).toContain('<bdi dir="ltr">mine.md</bdi>، خط <bdi dir="ltr">5</bdi>: کد محرک ناشناخته <bdi dir="ltr">BOGUS</bdi>')
    expect(markup).toContain('<bdi dir="ltr">mine.md</bdi>: هیچ درسی در فایل نیست')
  })

  it('says how many came in, and which lines were left out because the library holds them, by file', () => {
    const markup = html(createElement(ImportLines, {
      outcome: { result: 'imported', answer: { imported: 36, skipped: [{ file: 'spec-seeds.md', line: 9 }, { file: 'spec-seeds.md', line: 17 }] } },
    }), 'en')
    expect(markup).toContain('<bdi dir="ltr">36</bdi> imported as drafts · <bdi dir="ltr">2</bdi> already in the library')
    expect(markup).toContain('Left out, already there — <bdi dir="ltr">spec-seeds.md</bdi>, lines <bdi dir="ltr">9, 17</bdi>')
  })
})

describe('the bundled seeds', () => {
  it('ride in the bundle whole: the spec’s 23 and SMB’s 15', () => {
    expect(SEED_FILES.map((file) => file.name)).toEqual(['spec-seeds.md', 'smb-7-mistakes.md'])
    expect(SEED_COUNT).toBe(38)
  })
})
