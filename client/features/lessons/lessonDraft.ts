import { OWN_MENTOR } from '../../../shared/lessons/mentors.ts'
import { LESSON_TRIGGER_CODES, type LessonTrigger } from '../../../shared/lessons/triggers.ts'
import {
  characterCount, LESSON_DETAIL_MAX, LESSON_MENTOR_MAX, LESSON_SOURCE_REF_MAX, LESSON_TEXT_MAX, LessonEditSchema,
  type Lesson, type LessonEdit, type LessonPolarity, type LessonSourceKind, type LessonStatus,
} from '../../../shared/schemas/lesson.ts'

/**
 * **The lesson form's boxes, as typed** (MENTOR-1A, D-918) — pure, so the counter, the save's readiness and a promoted
 * card's prefill are tested without a browser. The boxes hold strings; `editOf` turns them into what the server takes,
 * or null while something is not yet a lesson: the text empty or over 280, no mentor, no polarity chosen.
 */
export interface LessonDraft {
  readonly text: string
  readonly detail: string
  readonly mentor: string
  readonly sourceKind: LessonSourceKind
  readonly sourceRef: string
  readonly triggers: readonly LessonTrigger[]
  /** No default: whether it is a strength or a weakness is his to say (null until he presses one). */
  readonly polarity: LessonPolarity | null
  readonly status: LessonStatus
  readonly pinned: boolean
  /**
   * His tags as he ticked them in this form (TAG-2) — **null until he ticks one**: untouched, nothing about the lesson's
   * tags is sent and they stay as they are (data-integrity-reviewer's MAJOR: a form that started from a read not yet
   * landed must never send an empty set over the lesson's tags).
   */
  readonly tagIds: readonly string[] | null
}

/** A lesson he starts on the page, or from a card or a review answer: his own, active, until he says otherwise. */
export function newDraft(text = ''): LessonDraft {
  return { text: oneLine(text).trim(), detail: '', mentor: OWN_MENTOR, sourceKind: 'OWN_JOURNAL', sourceRef: '', triggers: [], polarity: null, status: 'ACTIVE', pinned: false, tagIds: null }
}

export function draftOf(lesson: Lesson): LessonDraft {
  return {
    text: lesson.text_fa, detail: lesson.detail_fa ?? '', mentor: lesson.mentor, sourceKind: lesson.source_kind, sourceRef: lesson.source_ref ?? '',
    triggers: lesson.triggers, polarity: lesson.polarity, status: lesson.status, pinned: lesson.pinned, tagIds: null,
  }
}

/** A lesson is one line: a pasted line break becomes a space, as typed. */
export const oneLine = (text: string): string => text.replace(/\r\n|\r|\n/g, ' ')

/** The counter under the text: what is left of 280, by characters as the table counts them — below zero when over. */
export function charactersLeft(text: string): number {
  return LESSON_TEXT_MAX - characterCount(text.trim())
}

/** A tick on or off, the list kept in the registry's order. */
export function withTrigger(triggers: readonly LessonTrigger[], code: LessonTrigger, ticked: boolean): LessonTrigger[] {
  const next = new Set(triggers)
  if (ticked) next.add(code)
  else next.delete(code)
  return LESSON_TRIGGER_CODES.filter((one) => next.has(one))
}

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim())

/** What the server takes — or null while the boxes do not yet make a lesson (the save stays off). */
export function editOf(draft: LessonDraft): LessonEdit | null {
  if (draft.polarity === null) return null
  const text = draft.text.trim()
  const mentor = draft.mentor.trim()
  if (text === '' || characterCount(text) > LESSON_TEXT_MAX || mentor === '' || characterCount(mentor) > LESSON_MENTOR_MAX) return null
  const detail = orNull(draft.detail)
  const sourceRef = orNull(draft.sourceRef)
  if ((detail !== null && characterCount(detail) > LESSON_DETAIL_MAX) || (sourceRef !== null && characterCount(sourceRef) > LESSON_SOURCE_REF_MAX)) return null
  const edit = LessonEditSchema.safeParse({
    text_fa: text, detail_fa: detail, source_kind: draft.sourceKind, mentor, source_ref: sourceRef === null ? null : oneLine(sourceRef),
    triggers: [...draft.triggers], polarity: draft.polarity, pinned: draft.pinned, status: draft.status,
  })
  return edit.success ? edit.data : null
}

/** The same boxes, his tags aside — whether they changed is `tagIdsToSend`'s to say, against what the lesson carries. */
export function sameDraft(a: LessonDraft, b: LessonDraft): boolean {
  return JSON.stringify({ ...a, tagIds: null }) === JSON.stringify({ ...b, tagIds: null })
}

/**
 * **What the save sends of his tags** (TAG-2): the set he ticked — only when he ticked, and only when it differs from
 * what the lesson carries (`stored`; a new lesson carries none). Never while `stored` is not known (its read not
 * landed, or refused): then the field offers no ticks and the lesson's tags stay as they are. Undefined = send none.
 */
export function tagIdsToSend(ticked: readonly string[] | null, stored: readonly string[] | null): string[] | undefined {
  if (ticked === null || stored === null) return undefined
  const same = ticked.length === stored.length && ticked.every((id) => stored.includes(id))
  return same ? undefined : [...ticked]
}
