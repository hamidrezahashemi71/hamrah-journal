import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { offersLesson } from '../../shared/card-kinds/lesson.ts'
import { LessonCreateRequestSchema, LessonEditRequestSchema, LessonImportSchema, LessonStatusInputSchema } from '../../shared/schemas/lesson.ts'
import { LessonTagsInputSchema } from '../../shared/schemas/lesson-tag.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { importPlan, parseLessonFiles } from '../domain/lessons/parse-import.ts'
import { getCard } from '../repository/cards.ts'
import { readLessonTags, setLessonTags } from '../repository/lesson-tags.ts'
import { createLesson, heldTexts, insertDrafts, listLessons, setLessonStatus, updateLesson } from '../repository/lessons.ts'

/**
 * **«درس‌ها», the lesson library** (MENTOR-1A, D-916 … D-918): the list, a lesson written or promoted, an edit, a draft's
 * status in one press, and the markdown import. One library for the journal, the same on every account. No delete
 * (scope-warden): archive is the way out of sight until 1C's «discard».
 *
 * **His tags on a lesson** (TAG-2, D-1084): any account's (his ruling); the form's save carries the whole set with the
 * lesson in one transaction (`tag_ids` — left out of an edit, the tags stay), and the row's «…» sends the set alone,
 * which is not a lesson edit. A tag refused (`TagRefused`, a `WriteRefused`): a 400 with a sentence, nothing written.
 */
const notFound = { error: 'not found' } as const

export function lessonRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  return new Hono()
    .get('/lessons', (c) => c.json({ lessons: listLessons(db) }))
    /**
     * A lesson he wrote. Promoted from a card (`from_card_id`): only from a card in the journal, not in the bin, of a kind
     * the registry offers «تبدیل به درس» on — the menu offers it nowhere else, and a hand-made request is refused too.
     */
    .post('/lessons', zValidator('json', LessonCreateRequestSchema), (c) => {
      const { tag_ids: tagIds, ...input } = c.req.valid('json')
      if (input.from_card_id !== null) {
        const card = getCard(db, input.from_card_id)
        if (card === null) return c.json({ error: 'that card is not in the journal — it may be in the bin' } as const, 400)
        if (!offersLesson(card.kind)) return c.json({ error: 'a lesson is promoted from a #note, an #analysis or a #result' } as const, 400)
      }
      const at = nowIsoWithOffset(now())
      const lesson = db.transaction(() => {
        const made = createLesson(db, input, at, newId)
        if (tagIds !== undefined) setLessonTags(db, made.id, tagIds, at)
        return made
      })()
      return c.json(lesson, 201)
    })
    .patch('/lessons/:id', zValidator('json', LessonEditRequestSchema), (c) => {
      const { tag_ids: tagIds, ...edit } = c.req.valid('json')
      const at = nowIsoWithOffset(now())
      const lesson = db.transaction(() => {
        const changed = updateLesson(db, c.req.param('id'), edit, at)
        if (changed !== null && tagIds !== undefined) setLessonTags(db, changed.id, tagIds, at)
        return changed
      })()
      return lesson === null ? c.json(notFound, 404) : c.json(lesson)
    })
    /** «فعال کردن» and «بایگانی» on a draft's row (S2: one press each). */
    .put('/lessons/:id/status', zValidator('json', LessonStatusInputSchema), (c) => {
      const lesson = setLessonStatus(db, c.req.param('id'), c.req.valid('json').status, nowIsoWithOffset(now()))
      return lesson === null ? c.json(notFound, 404) : c.json(lesson)
    })
    /**
     * **The import** (D-917): every file read first, all or nothing — a refusal (422) lists each fault at its file and
     * line and writes nothing. Then, in one transaction, the lessons whose text the library does not already hold are
     * written as DRAFTs of no account; the others are answered by their line, never left out silently.
     */
    .post('/lessons/import', zValidator('json', LessonImportSchema), (c) => {
      const read = parseLessonFiles(c.req.valid('json').files)
      if (!read.ok) return c.json({ errors: [...read.errors] }, 422)
      const answer = db.transaction(() => {
        const plan = importPlan(read.lessons, heldTexts(db))
        insertDrafts(db, plan.drafts, nowIsoWithOffset(now()), newId)
        return { imported: plan.drafts.length, skipped: [...plan.skipped] }
      })()
      return c.json(answer)
    })
    /** Every account's tags and each live lesson's, for the lessons page and the form (TAG-2). */
    .get('/lesson-tags', (c) => c.json(readLessonTags(db)))
    /** The lesson's whole set; a lesson deleted, or none, is a 404. Answers the ids it now carries, in the journal's order. */
    .put('/lessons/:id/tags', zValidator('json', LessonTagsInputSchema), (c) => {
      const tagIds = setLessonTags(db, c.req.param('id'), c.req.valid('json').tag_ids, nowIsoWithOffset(now()))
      return tagIds === null ? c.json(notFound, 404) : c.json({ tag_ids: tagIds })
    })
}

/** The client's typed view of these routes alone (`client/features/lessons/api.ts`), as `StatsAppType` is. */
export type LessonsAppType = ReturnType<typeof lessonRoutes>
