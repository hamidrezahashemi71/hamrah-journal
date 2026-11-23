import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { Lesson } from '../../../shared/schemas/lesson.ts'
import type { LessonTagsView } from '../../../shared/schemas/lesson-tag.ts'
import type { Tag } from '../../../shared/schemas/tag.ts'
import { LanguageContext } from '../../app/locale/useWords.ts'
import { TagChipList } from '../tags/index.ts'
import { filterLessons, NO_FILTER } from './filter.ts'
import { draftOf, newDraft, sameDraft, tagIdsToSend } from './lessonDraft.ts'
import { LessonRow } from './LessonRow.tsx'
import { filterTagGroups, sectionsFor, tagIdsOf, tagsOfIds } from './lessonTags.ts'

/**
 * **His tags on «درس‌ها»** (TAG-2, D-1084) — pure and as markup (no DOM layer, D-034): any account's tags, one section
 * under «Tags» or one per account by its name; an archived tag, or a tag of an archived account, offered only where the
 * lesson already carries it; the filter's choices only the tags some lesson carries; the tag filter AND the others,
 * `NONE` a lesson with no tag; the form's tags a set; the row's chips the card's own, marked as a lesson's.
 */
const FENE = '00000000-0000-4000-8000-0000000000a1'
const ALPARI = '00000000-0000-4000-8000-0000000000a2'
const tag = (id: string, account: string, name: string, over: Partial<Tag> = {}): Tag => ({
  id, account_id: account, name, colour: 'teal', emoji: null, archived_at: null, sort_order: 0, created_at: '2026-11-01T09:00:00+03:30', ...over,
})
const VIDEO = tag('00000000-0000-4000-8000-0000000000b1', FENE, 'ویدیو')
const DEEP = tag('00000000-0000-4000-8000-0000000000b2', FENE, 'تفکر عمیق', { archived_at: '2026-11-20T09:00:00+03:30' })
const PODCAST = tag('00000000-0000-4000-8000-0000000000b3', ALPARI, 'پادکست', { emoji: '🎧' })
const L1 = '00000000-0000-4000-8000-0000000000c1'
const L2 = '00000000-0000-4000-8000-0000000000c2'
const view = (over: Partial<LessonTagsView> = {}): LessonTagsView => ({
  accounts: [{ id: FENE, name: 'FeneFX', archived_at: null }, { id: ALPARI, name: 'Alpari', archived_at: null }],
  list: [VIDEO, DEEP, PODCAST],
  by_lesson: { [L1]: [VIDEO.id, PODCAST.id] },
  ...over,
})
const ids = (sections: ReturnType<typeof sectionsFor>) => sections.map((section) => [section.heading, section.tags.map((one) => one.name)])

describe('the menu’s sections', () => {
  it('names each account when more than one offers a tag, and offers an archived tag only where it is carried', () => {
    expect(ids(sectionsFor(view(), [], 'Tags'))).toEqual([['FeneFX', ['ویدیو']], ['Alpari', ['پادکست']]])
    expect(ids(sectionsFor(view(), [DEEP.id], 'Tags'))).toEqual([['FeneFX', ['ویدیو', 'تفکر عمیق']], ['Alpari', ['پادکست']]])
  })

  it('is one section under «Tags» when one account offers any — a card’s menu’s shape — and an empty one when none does', () => {
    const one = view({ accounts: [{ id: FENE, name: 'FeneFX', archived_at: null }, { id: ALPARI, name: 'Alpari', archived_at: '2026-11-21T09:00:00+03:30' }] })
    expect(ids(sectionsFor(one, [], 'Tags'))).toEqual([['Tags', ['ویدیو']]]) // an archived account's tag is no offer…
    expect(ids(sectionsFor(one, [PODCAST.id], 'Tags'))).toEqual([['FeneFX', ['ویدیو']], ['Alpari', ['پادکست']]]) // …but one it carries is
    expect(ids(sectionsFor(null, [], 'Tags'))).toEqual([['Tags', []]])
    expect(ids(sectionsFor(view({ list: [DEEP] }), [], 'Tags'))).toEqual([['Tags', []]])
  })
})

describe('the filter', () => {
  it('offers the tags some lesson carries, by account', () => {
    expect(filterTagGroups(view()).map((group) => [group.name, group.tags.map((one) => one.name)])).toEqual([['FeneFX', ['ویدیو']], ['Alpari', ['پادکست']]])
    expect(filterTagGroups(view({ by_lesson: {} }))).toEqual([])
    expect(filterTagGroups(null)).toEqual([])
  })

  it('narrows by a tag, AND the other filters; NONE is a lesson with no tag', () => {
    const lesson = (id: string, mentor: string): Lesson => ({
      id, account_id: null, text_fa: 'درس', detail_fa: null, source_kind: 'MENTOR', mentor, source_ref: null, from_card_id: null, from_day_review: null,
      triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', created_at: '2026-11-03T09:00:00+03:30', updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null,
    })
    const library = [lesson(L1, 'Toma'), lesson(L2, 'Brooks')]
    const shown = (filter: Partial<typeof NO_FILTER>): string[] => filterLessons(library, { ...NO_FILTER, ...filter }, (id) => tagIdsOf(view(), id)).map((one) => one.id)
    expect(shown({})).toEqual([L1, L2])
    expect(shown({ tag: PODCAST.id })).toEqual([L1])
    expect(shown({ tag: 'NONE' })).toEqual([L2])
    expect(shown({ tag: PODCAST.id, mentor: 'Brooks' })).toEqual([])
    expect(filterLessons(library, { ...NO_FILTER, tag: PODCAST.id })).toEqual([]) // before the tags are read, no lesson carries one
  })
})

describe('the form’s tags', () => {
  it('are sent only when he changed them — never untouched, never over a read not landed (data-integrity-reviewer’s MAJOR)', () => {
    expect(newDraft('x').tagIds).toBeNull()
    const edit = draftOf({
      id: L1, account_id: null, text_fa: 'درس', detail_fa: null, source_kind: 'MENTOR', mentor: 'Toma', source_ref: null, from_card_id: null, from_day_review: null,
      triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', created_at: '2026-11-03T09:00:00+03:30', updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null,
    })
    expect(edit.tagIds).toBeNull()
    expect(sameDraft(edit, { ...edit, tagIds: [VIDEO.id] })).toBe(true) // his tags are judged apart, against the lesson's
    expect(tagIdsToSend(null, [VIDEO.id])).toBeUndefined() // untouched: an edit of the words sends no tags
    expect(tagIdsToSend([], null)).toBeUndefined() // the lesson's not read yet: nothing sent over them
    expect(tagIdsToSend([PODCAST.id, VIDEO.id], [VIDEO.id, PODCAST.id])).toBeUndefined() // ticked off and on: no change
    expect(tagIdsToSend([VIDEO.id], [VIDEO.id, PODCAST.id])).toEqual([VIDEO.id])
    expect(tagIdsToSend([], [VIDEO.id])).toEqual([]) // he took the last one off: that is sent
    expect(tagIdsToSend([], [])).toBeUndefined() // a new lesson left untagged
    expect(tagsOfIds(view(), [PODCAST.id, VIDEO.id]).map((one) => one.name)).toEqual(['ویدیو', 'پادکست']) // chips in the journal's order
  })
})

describe('the chips, as markup', () => {
  const html = (element: ReactElement): string => renderToStaticMarkup(createElement(LanguageContext, { value: 'fa' }, element))

  it('are the card’s own chips, marked as a lesson’s — an archived tag quieter and named so; none, nothing', () => {
    const markup = html(createElement(TagChipList, { tags: [PODCAST, DEEP], of: 'lesson' }))
    expect(markup).toContain('data-lesson-tags="true"')
    expect(markup).not.toContain('data-card-tags')
    expect(markup).toMatch(/data-tag="پادکست"[^>]*><span[^>]*aria-hidden="true"><\/span><bdi dir="auto">🎧 پادکست<\/bdi>/)
    expect(markup).toMatch(/data-tag="تفکر عمیق" data-archived="" title="تفکر عمیق — بایگانی‌شده"/)
    expect(html(createElement(TagChipList, { tags: [VIDEO], of: 'card' }))).toContain('data-card-tags="true"')
    expect(html(createElement(TagChipList, { tags: [], of: 'lesson' }))).toBe('')
  })

  it('stand in a lesson’s row with its «…» beside the edit', () => {
    const lesson: Lesson = {
      id: L1, account_id: null, text_fa: 'درس', detail_fa: null, source_kind: 'MENTOR', mentor: 'Toma', source_ref: null, from_card_id: null, from_day_review: null,
      triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE', created_at: '2026-11-03T09:00:00+03:30', updated_at: '2026-11-03T09:00:00+03:30', deleted_at: null,
    }
    const markup = html(createElement('ul', null, createElement(LessonRow, {
      lesson, tags: [VIDEO], tagMenu: createElement('span', { 'data-menu-slot': '' }), busy: false, onEdit: () => undefined, onStatus: () => undefined,
    })))
    expect(markup).toMatch(/data-lesson-tags="true"[^]*data-tag="ویدیو"/)
    expect(markup).toMatch(/data-menu-slot=""[^]*data-lesson-edit="true"/)
  })
})
