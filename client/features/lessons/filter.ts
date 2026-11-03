import { mentorsOf } from '../../../shared/lessons/mentors.ts'
import type { LessonTrigger } from '../../../shared/lessons/triggers.ts'
import type { Lesson, LessonStatus } from '../../../shared/schemas/lesson.ts'
import { foldForSearch } from '../../app/locale/fold.ts'

/**
 * **What the library shows** (MENTOR-1A, spec §5 "Lessons page"; D-918) — pure, so the page only draws it. Four filters,
 * all at once (AND): a status (none = all three), a mentor (none = all), a trigger (none = any; `NONE` = a lesson tied to
 * no trigger), and words. A view aid only: nothing is stored, nothing is left out of a backup or an import.
 */
export type TriggerFilter = LessonTrigger | 'NONE'

export interface LessonFilter {
  readonly status: LessonStatus | null
  readonly mentor: string | null
  readonly trigger: TriggerFilter | null
  readonly search: string
}

export const NO_FILTER: LessonFilter = { status: null, mentor: null, trigger: null, search: '' }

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

export function filterLessons(lessons: readonly Lesson[], filter: LessonFilter): Lesson[] {
  return lessons.filter((lesson) =>
    inStatus(lesson, filter.status) && (filter.mentor === null || lesson.mentor === filter.mentor) && hasTrigger(lesson, filter.trigger) && hasWords(lesson, filter.search))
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
