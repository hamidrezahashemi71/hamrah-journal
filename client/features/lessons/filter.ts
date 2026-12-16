import { mentorsOf } from '../../../shared/lessons/mentors.ts'
import type { LessonTrigger } from '../../../shared/lessons/triggers.ts'
import type { Lesson, LessonStatus } from '../../../shared/schemas/lesson.ts'
import { foldForSearch } from '../../../shared/search/fold.ts'

/**
 * **What the library shows** (MENTOR-1A, spec §5 "Lessons page"; D-918) — pure, so the page only draws it. Five filters,
 * all at once (AND): a status (none = all three), a mentor (none = all), a trigger (none = any; `NONE` = a lesson tied to
 * no trigger), one of his tags (TAG-2: none = any; `NONE` = a lesson with no tag), and words. A view aid only: nothing
 * is stored, nothing is left out of a backup or an import.
 */
export type TriggerFilter = LessonTrigger | 'NONE'

/** A tag's id, or `NONE` (TAG-2) — an id is a UUID, so the two never meet. */
export type TagFilter = string

export interface LessonFilter {
  readonly status: LessonStatus | null
  readonly mentor: string | null
  readonly trigger: TriggerFilter | null
  readonly tag: TagFilter | null
  readonly search: string
}

export const NO_FILTER: LessonFilter = { status: null, mentor: null, trigger: null, tag: null, search: '' }

const inStatus = (lesson: Lesson, status: LessonStatus | null): boolean => status === null || lesson.status === status

function hasTrigger(lesson: Lesson, trigger: TriggerFilter | null): boolean {
  if (trigger === null) return true
  return trigger === 'NONE' ? lesson.triggers.length === 0 : lesson.triggers.includes(trigger)
}

/** His words, its note, its mentor and its source — folded, so «ی» and «ي», or a ZWNJ, never decide a match. */
function hasWords(lesson: Lesson, search: string): boolean {
  const wanted = foldForSearch(search)
  if (wanted === '') return true
  return [lesson.text_fa, lesson.detail_fa ?? '', lesson.mentor, lesson.source_ref ?? ''].some((text) => foldForSearch(text).includes(wanted))
}

function hasTag(tags: readonly string[], tag: TagFilter | null): boolean {
  if (tag === null) return true
  return tag === 'NONE' ? tags.length === 0 : tags.includes(tag)
}

/** `tagsOf` — each lesson's tag ids (TAG-2); none until the tags are read. */
export function filterLessons(lessons: readonly Lesson[], filter: LessonFilter, tagsOf: (id: string) => readonly string[] = () => []): Lesson[] {
  return lessons.filter((lesson) =>
    inStatus(lesson, filter.status) && (filter.mentor === null || lesson.mentor === filter.mentor) && hasTrigger(lesson, filter.trigger)
    && hasTag(tagsOf(lesson.id), filter.tag) && hasWords(lesson, filter.search))
}

/**
 * **What a search's landing does on «درس‌ها»** (SEARCH-1, D-1178; UX-14 item 4, D-1200), with the library read: `gone` — a
 * lesson no longer in it, said once; `unfilter` — in it but hidden by a filter, cleared first; `here` — in view to flash.
 */
export function landingOn(id: string, lessons: readonly Lesson[], shown: readonly Lesson[]): 'gone' | 'unfilter' | 'here' {
  if (!lessons.some((lesson) => lesson.id === id)) return 'gone'
  return shown.some((lesson) => lesson.id === id) ? 'here' : 'unfilter'
}

/**
 * The mentor chips: each mentor with a lesson in the status shown, and how many — counted before the words and the
 * trigger, so a chip's number does not jump while he types. The spec's seed mentors first, then the others as the
 * library first names them (`mentorsOf`).
 */
export function mentorCounts(lessons: readonly Lesson[], status: LessonStatus | null): { readonly mentor: string; readonly count: number }[] {
  const shown = lessons.filter((lesson) => inStatus(lesson, status))
  return mentorsOf(shown)
    .map((mentor) => ({ mentor, count: shown.filter((lesson) => lesson.mentor === mentor).length }))
    .filter((chip) => chip.count > 0)
}
