import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { offersLesson } from '../../shared/card-kinds/lesson.ts'
import { LessonEditSchema, LessonImportSchema, LessonInputSchema, LessonStatusInputSchema } from '../../shared/schemas/lesson.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { importPlan, parseLessonFiles } from '../domain/lessons/parse-import.ts'
import { getCard } from '../repository/cards.ts'
import { createLesson, heldTexts, insertDrafts, listLessons, setLessonStatus, updateLesson } from '../repository/lessons.ts'

/**
 * **«درس‌ها», the lesson library** (MENTOR-1A, D-916 … D-918): the list, a lesson written or promoted, an edit, a draft's
 * status in one press, and the markdown import. One library for the journal, the same on every account. No delete
 * (scope-warden): archive is the way out of sight until 1C's «discard».
 */
const notFound = { error: 'not found' } as const

export function lessonRoutes({ db, now, newId }: { db: Db; now: () => Date; newId: () => string }) {
  return new Hono()
    .get('/lessons', (c) => c.json({ lessons: listLessons(db) }))
    /**
     * A lesson he wrote. Promoted from a card (`from_card_id`): only from a card in the journal, not in the bin, of a kind
     * the registry offers «تبدیل به درس» on — the menu offers it nowhere else, and a hand-made request is refused too.
     */
    .post('/lessons', zValidator('json', LessonInputSchema), (c) => {
      const input = c.req.valid('json')
      if (input.from_card_id !== null) {
        const card = getCard(db, input.from_card_id)
        if (card === null) return c.json({ error: 'that card is not in the journal — it may be in the bin' } as const, 400)
        if (!offersLesson(card.kind)) return c.json({ error: 'a lesson is promoted from a #note, an #analysis or a #result' } as const, 400)
      }
      return c.json(createLesson(db, input, nowIsoWithOffset(now()), newId), 201)
    })
    .patch('/lessons/:id', zValidator('json', LessonEditSchema), (c) => {
      const lesson = updateLesson(db, c.req.param('id'), c.req.valid('json'), nowIsoWithOffset(now()))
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
}

/** The client's typed view of these routes alone (`client/features/lessons/api.ts`), as `StatsAppType` is. */
export type LessonsAppType = ReturnType<typeof lessonRoutes>
