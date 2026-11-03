import { hc } from 'hono/client'

import type { LessonsAppType } from '../../../server/http/lesson-routes.ts'
import type { Lesson, LessonEdit, LessonImportAnswer, LessonImportError, LessonInput, LessonStatus } from '../../../shared/schemas/lesson.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * Every request about «درس‌ها» (MENTOR-1A, D-916 … D-918), through a typed client of the lesson routes alone. Each write
 * is `announced` (D-845): the page reads with `refetch: 'on-day-change'`, so a lesson promoted from the day view is in
 * the library the next time it is drawn, and a status press re-reads the list it was made from.
 */
const lessons = hc<LessonsAppType>('/api')

export async function listLessons(signal: AbortSignal): Promise<Lesson[]> {
  return (await unwrap<{ lessons: Lesson[] }>(await lessons.lessons.$get(undefined, { init: { signal } }))).lessons
}

export async function createLesson(input: LessonInput): Promise<Lesson> {
  return announced(unwrap<Lesson>(await lessons.lessons.$post({ json: input })))
}

export async function editLesson(id: string, edit: LessonEdit): Promise<Lesson> {
  return announced(unwrap<Lesson>(await lessons.lessons[':id'].$patch({ param: { id }, json: edit })))
}

/** «فعال کردن» and «بایگانی» on a draft's row. */
export async function setLessonStatus(id: string, status: LessonStatus): Promise<Lesson> {
  return announced(unwrap<Lesson>(await lessons.lessons[':id'].status.$put({ param: { id }, json: { status } })))
}

/**
 * The import: the files' text, read in the browser (or the bundled seeds). A refusal is not an error to toast — it is the
 * list of lines to fix, said inline in the dialog (D-818) — so it comes back as a value.
 */
export type ImportOutcome = { readonly result: 'imported'; readonly answer: LessonImportAnswer } | { readonly result: 'refused'; readonly errors: readonly LessonImportError[] }

export async function importLessons(files: readonly { readonly name: string; readonly text: string }[]): Promise<ImportOutcome> {
  const response = await lessons.lessons.import.$post({ json: { files: [...files] } })
  if (response.status === 422) return { result: 'refused', errors: ((await response.json()) as { errors: LessonImportError[] }).errors }
  return { result: 'imported', answer: await announced(unwrap<LessonImportAnswer>(response)) }
}
