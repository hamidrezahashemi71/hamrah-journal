import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'
import { CardTagsInputSchema, TagSchema } from './tag.ts'

/**
 * **His tags on a lesson** — migration 0082, TAG-2 (D-1084). The library is the journal's and his tags are per account,
 * so a lesson takes **any account's** tag (his plan-mode ruling, 2026-11-23): the lessons page offers every account's,
 * and an account switch changes nothing there. The same limits as a card's set (`CardTagsInputSchema`).
 */
export const LessonTagIdsSchema = CardTagsInputSchema.shape.tag_ids

/** A lesson's whole set of tags, replaced in one request — the row's «…» sends the set it now shows. */
export const LessonTagsInputSchema = z.strictObject({ tag_ids: LessonTagIdsSchema })

/** One row of `lesson_tags` (0082), as a backup holds it. */
export const LessonTagSchema = z.strictObject({ lesson_id: IdSchema, tag_id: IdSchema, added_at: IsoInstantSchema })
export type LessonTag = z.infer<typeof LessonTagSchema>

/** An account that holds a tag, named for the menu's and the filter's headings when more than one does. */
export const LessonTagAccountSchema = z.strictObject({ id: IdSchema, name: z.string(), archived_at: IsoInstantSchema.nullable() })

/**
 * **What the lessons page and the lesson form read** (`GET /api/lesson-tags`): the accounts that hold a tag, in the
 * journal's order; every tag of every account, archived ones too — a chip needs an archived tag's name and colour — in
 * the accounts' order, then his; and each live lesson's tag ids, in that order.
 */
export const LessonTagsViewSchema = z.strictObject({
  accounts: z.array(LessonTagAccountSchema),
  list: z.array(TagSchema),
  by_lesson: z.record(IdSchema, z.array(IdSchema)),
})
export type LessonTagsView = z.infer<typeof LessonTagsViewSchema>
