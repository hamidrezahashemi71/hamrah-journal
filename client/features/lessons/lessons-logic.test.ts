import { describe, expect, it } from 'vitest'

import type { Lesson } from '../../../shared/schemas/lesson.ts'
import { filterLessons, landingOn, mentorCounts, NO_FILTER } from './filter.ts'
import { charactersLeft, draftOf, editOf, newDraft, withTrigger } from './lessonDraft.ts'

/**
 * **The library's filters and the form's boxes** (MENTOR-1A, D-918) — pure: the four filters at once, the mentor chips
 * counted before the words, the 280 counter by code points, a promoted text made one line, the save off until the
 * boxes make a lesson, and the ticks kept in the registry's order.
 */
let ids = 0
const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`, account_id: null, text_fa: 'درس', detail_fa: null, source_kind: 'MENTOR',
  mentor: 'Brooks', source_ref: null, from_card_id: null, from_day_review: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
  created_at: '2026-11-03T09:00:00+03:30', updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null, ...over,
})

describe('the library’s filters', () => {
  const library = [
    lesson({ text_fa: 'تارگت از ساختار چارت می‌آید', triggers: ['PRE_SESSION'] }),
    lesson({ text_fa: 'صبر یعنی اطمینان', mentor: 'Jeff Holden (SMB)', status: 'DRAFT', triggers: ['AFTER_LOSS'], detail_fa: 'Patience is confidence' }),
    lesson({ text_fa: 'در معاملهٔ باز نگاه نکن', mentor: 'Jeff Holden (SMB)', status: 'DRAFT' }),
    lesson({ text_fa: 'اول زنده بمان', mentor: 'Toma', status: 'ARCHIVED', source_ref: 'MENTOR_NOTES_Toma' }),
  ]
  const texts = (filter: Partial<typeof NO_FILTER>): string[] => filterLessons(library, { ...NO_FILTER, ...filter }).map((one) => one.text_fa)

  it('shows everything with no filter, and narrows by each filter and by all of them at once', () => {
    expect(texts({})).toHaveLength(4)
    expect(texts({ status: 'DRAFT' })).toEqual(['صبر یعنی اطمینان', 'در معاملهٔ باز نگاه نکن'])
    expect(texts({ mentor: 'Toma' })).toEqual(['اول زنده بمان'])
    expect(texts({ trigger: 'AFTER_LOSS' })).toEqual(['صبر یعنی اطمینان'])
    expect(texts({ trigger: 'NONE' })).toEqual(['در معاملهٔ باز نگاه نکن', 'اول زنده بمان'])
    expect(texts({ status: 'DRAFT', mentor: 'Jeff Holden (SMB)', trigger: 'NONE' })).toEqual(['در معاملهٔ باز نگاه نکن'])
  })

  it('finds words in the text, the note, the mentor and the source — whatever spelling of «ی», case, or ZWNJ', () => {
    expect(texts({ search: 'اطمينان' })).toEqual(['صبر یعنی اطمینان']) // an Arabic yeh typed
    expect(texts({ search: 'patience' })).toEqual(['صبر یعنی اطمینان'])
    expect(texts({ search: 'معاملهٔباز' })).toEqual([]) // a space is not a ZWNJ
    expect(texts({ search: 'mentor_notes' })).toEqual(['اول زنده بمان'])
    expect(texts({ search: 'smb' })).toHaveLength(2)
  })

  it('counts each mentor’s lessons in the status shown, the spec’s seed mentors first — never with a chip of none', () => {
    expect(mentorCounts(library, null)).toEqual([{ mentor: 'Brooks', count: 1 }, { mentor: 'Jeff Holden (SMB)', count: 2 }, { mentor: 'Toma', count: 1 }])
    expect(mentorCounts(library, 'DRAFT')).toEqual([{ mentor: 'Jeff Holden (SMB)', count: 2 }])
  })

  it('lands a search on a lesson in view, clears a filter hiding one first, and says a lesson the library no longer holds is gone', () => {
    const drafts = filterLessons(library, { ...NO_FILTER, status: 'DRAFT' })
    const [shown, hidden] = [drafts[0]?.id ?? '', library[0]?.id ?? '']
    expect(landingOn(shown, library, drafts)).toBe('here')
    expect(landingOn(hidden, library, drafts)).toBe('unfilter')
    expect(landingOn(lesson().id, library, drafts)).toBe('gone')
  })
})

describe('the lesson form', () => {
  it('counts 280 by characters as the table does — an emoji is one, the ends’ spaces none', () => {
    expect(charactersLeft('')).toBe(280)
    expect(charactersLeft(`  ${'😀'.repeat(280)}  `)).toBe(0)
    expect(charactersLeft('د'.repeat(281))).toBe(-1)
  })

  it('starts a promoted text as his own active lesson, made one line, with no polarity chosen', () => {
    expect(newDraft('اول موفقیت‌ها.\nبعد اشتباه‌ها.  ')).toEqual({
      text: 'اول موفقیت‌ها. بعد اشتباه‌ها.', detail: '', mentor: 'خودم', sourceKind: 'OWN_JOURNAL', sourceRef: '', triggers: [], polarity: null, status: 'ACTIVE', pinned: false, tagIds: null,
    })
  })

  it('keeps the save off until the boxes make a lesson: a polarity, a text of 1–280, a mentor', () => {
    const ready = { ...newDraft('نفس، بعد تصمیم.'), polarity: 'STRENGTH' as const }
    expect(editOf(ready)).toEqual({
      text_fa: 'نفس، بعد تصمیم.', detail_fa: null, source_kind: 'OWN_JOURNAL', mentor: 'خودم', source_ref: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
    })
    expect(editOf({ ...ready, polarity: null })).toBeNull()
    expect(editOf({ ...ready, text: '   ' })).toBeNull()
    expect(editOf({ ...ready, text: 'د'.repeat(281) })).toBeNull()
    expect(editOf({ ...ready, mentor: '' })).toBeNull()
    expect(editOf({ ...ready, sourceRef: 'r'.repeat(301) })).toBeNull()
  })

  it('reads a lesson back into the boxes it was saved from', () => {
    const saved = lesson({ detail_fa: 'note', source_ref: 'ref', triggers: ['AFTER_LOSS'], polarity: 'WEAKNESS', pinned: true, status: 'DRAFT' })
    const edit = editOf(draftOf(saved))
    expect(edit).toEqual({ text_fa: 'درس', detail_fa: 'note', source_kind: 'MENTOR', mentor: 'Brooks', source_ref: 'ref', triggers: ['AFTER_LOSS'], polarity: 'WEAKNESS', pinned: true, status: 'DRAFT' })
  })

  it('keeps the ticks in the registry’s order, whatever order he pressed them in', () => {
    expect(withTrigger(withTrigger([], 'WEEKLY_REVIEW', true), 'MOOD_END_OF_DAY', true)).toEqual(['MOOD_END_OF_DAY', 'WEEKLY_REVIEW'])
    expect(withTrigger(['MOOD_END_OF_DAY', 'WEEKLY_REVIEW'], 'MOOD_END_OF_DAY', false)).toEqual(['WEEKLY_REVIEW'])
  })
})
