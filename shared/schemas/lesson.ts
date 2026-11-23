import { z } from 'zod'

import { LessonSlotSchema, LessonTriggerSchema, TipReasonSchema } from '../lessons/triggers.ts'
import { LessonTagIdsSchema } from './lesson-tag.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **A lesson of «درس‌ها», and the log of its showings** (MENTOR-1A, migration 0059, D-916). The DDL holds the same rules
 * by name; every write, a restore's and an import's included, passes these first — and they are the stricter of the two
 * (`trim()` here takes every kind of space; SQLite's takes the plain one).
 *
 * `user_id` is not here on purpose: an inert column, 1 by its default, read and written by nothing (D-916).
 */
export const LESSON_SOURCE_KINDS = ['MENTOR', 'BOOK', 'VIDEO', 'STUDY', 'OWN_JOURNAL', 'CLAUDE'] as const
export const LessonSourceKindSchema = z.enum(LESSON_SOURCE_KINDS)

/** STRENGTH: something to repeat; WEAKNESS: something to avoid (the 21-Oct amendment, G-RES). */
export const LESSON_POLARITIES = ['STRENGTH', 'WEAKNESS'] as const
export const LessonPolaritySchema = z.enum(LESSON_POLARITIES)

/** A DRAFT is never shown as a tip; an import makes drafts only. */
export const LESSON_STATUSES = ['ACTIVE', 'DRAFT', 'ARCHIVED'] as const
export const LessonStatusSchema = z.enum(LESSON_STATUSES)

export const LESSON_TEXT_MAX = 280
export const LESSON_MENTOR_MAX = 40
export const LESSON_SOURCE_REF_MAX = 300
export const LESSON_DETAIL_MAX = 2000

/** Characters as SQLite's `length()` counts them: code points, so an emoji is one. */
export const characterCount = (text: string): number => Array.from(text).length

/** One line, no space at either end, 1 to `max` characters — `lesson_text_is_one_short_line` and its siblings. */
const oneLine = (max: number) =>
  z.string().refine(
    (text) => text.length > 0 && text === text.trim() && !/[\0\n\r]/.test(text) && characterCount(text) <= max,
    `expected one line of 1 to ${String(max)} characters, with no space at either end`,
  )

export const LessonTextSchema = oneLine(LESSON_TEXT_MAX)
export const LessonMentorSchema = oneLine(LESSON_MENTOR_MAX)
export const LessonSourceRefSchema = oneLine(LESSON_SOURCE_REF_MAX)

/** `lesson_detail_is_text`: not blank, at most 2000 characters; lines allowed. */
export const LessonDetailSchema = z
  .string()
  .refine((text) => text.trim().length > 0 && !text.includes('\0') && characterCount(text) <= LESSON_DETAIL_MAX, `expected 1 to ${String(LESSON_DETAIL_MAX)} characters`)

/** The registry's codes, each once (`lesson_triggers_are_a_list` holds only that it is a list). */
export const LessonTriggersSchema = z
  .array(LessonTriggerSchema)
  .refine((codes) => new Set(codes).size === codes.length, 'each trigger once')

const oneSourceAtMost = (lesson: { from_card_id?: string | null; from_day_review?: string | null }): boolean =>
  (lesson.from_card_id ?? null) === null || (lesson.from_day_review ?? null) === null

const ONE_SOURCE = 'a lesson comes from a card or from a reviewed day, never both'

export const LessonSchema = z
  .strictObject({
    id: IdSchema,
    account_id: IdSchema.nullable(),
    text_fa: LessonTextSchema,
    detail_fa: LessonDetailSchema.nullable(),
    source_kind: LessonSourceKindSchema,
    mentor: LessonMentorSchema,
    source_ref: LessonSourceRefSchema.nullable(),
    from_card_id: IdSchema.nullable(),
    from_day_review: LocalDaySchema.nullable(),
    triggers: LessonTriggersSchema,
    polarity: LessonPolaritySchema,
    pinned: z.boolean(),
    status: LessonStatusSchema,
    created_at: IsoInstantSchema,
    updated_at: IsoInstantSchema,
    deleted_at: IsoInstantSchema.nullable(),
  })
  .refine(oneSourceAtMost, ONE_SOURCE)

/** What the form sends to change a lesson: everything he writes. Where it came from is set once, at its creation. */
export const LessonEditSchema = z.strictObject({
  text_fa: LessonTextSchema,
  detail_fa: LessonDetailSchema.nullable(),
  source_kind: LessonSourceKindSchema,
  mentor: LessonMentorSchema,
  source_ref: LessonSourceRefSchema.nullable(),
  triggers: LessonTriggersSchema,
  polarity: LessonPolaritySchema,
  pinned: z.boolean(),
  status: LessonStatusSchema,
})

/**
 * A new lesson — written on the page, or promoted from a #note / #analysis / #result (`from_card_id`) or from a day
 * review's answer (`from_day_review`). Every lesson he writes is the journal's (account NULL, D-916).
 */
export const LessonInputSchema = LessonEditSchema.extend({
  from_card_id: IdSchema.nullable(),
  from_day_review: LocalDaySchema.nullable(),
}).refine(oneSourceAtMost, ONE_SOURCE)

/**
 * **The form's save, with the lesson's tags** (TAG-2, D-1084): `tag_ids` is the lesson's whole set, written in the same
 * transaction as the lesson — a refused tag writes no lesson. Left out of an edit, the tags stay as they are.
 */
export const LessonCreateRequestSchema = LessonEditSchema.extend({
  from_card_id: IdSchema.nullable(),
  from_day_review: LocalDaySchema.nullable(),
  tag_ids: LessonTagIdsSchema.optional(),
}).refine(oneSourceAtMost, ONE_SOURCE)
export const LessonEditRequestSchema = LessonEditSchema.extend({ tag_ids: LessonTagIdsSchema.optional() })

/** «فعال کردن» and «بایگانی» on a draft's row: its status alone. */
export const LessonStatusInputSchema = z.strictObject({ status: LessonStatusSchema })

export const LESSON_RESPONSES = ['USEFUL', 'NOT_NOW'] as const

/**
 * One showing of a lesson — MENTOR-1B writes them (`server/tips/`); a backup carries them. `trigger_code` is why it was
 * shown: a trigger of the table or the mentor's rotation (`TipReasonSchema`) — a file from before 1B holds triggers only,
 * which the wider list reads unchanged.
 */
export const LessonImpressionSchema = z
  .strictObject({
    id: IdSchema,
    lesson_id: IdSchema,
    account_id: IdSchema,
    broker_day: LocalDaySchema,
    slot: LessonSlotSchema,
    trigger_code: TipReasonSchema,
    shown_at: IsoInstantSchema,
    response: z.enum(LESSON_RESPONSES).nullable(),
    responded_at: IsoInstantSchema.nullable(),
  })
  .refine((row) => (row.response === null) === (row.responded_at === null), 'a response has its time, and only a response')

// ── Import (D-917) ────────────────────────────────────────────────────────────────────────────

export const LESSON_IMPORT_MAX_CHARS = 200_000

/** A markdown file's name and its text, read in the browser; the bundled seeds are posted the same way. */
export const LessonImportSchema = z.strictObject({
  files: z.array(z.strictObject({ name: z.string().min(1).max(200), text: z.string().max(LESSON_IMPORT_MAX_CHARS) })).min(1).max(10),
})

/**
 * Why a file was refused — each at its line (`0`: the file as a whole). Nothing is skipped silently: an unknown key or a
 * line of no known form is `UNKNOWN_LINE`, and the whole import stops.
 */
export const LESSON_IMPORT_ERRORS = ['UNKNOWN_TRIGGER', 'UNKNOWN_LINE', 'UNKNOWN_VALUE', 'MISSING', 'TOO_LONG', 'FIELD_WITHOUT_LESSON', 'NO_LESSONS'] as const

export const LessonImportErrorSchema = z.strictObject({
  file: z.string(),
  line: z.int().nonnegative(),
  code: z.enum(LESSON_IMPORT_ERRORS),
  /** The field it is about — `text`, `mentor`, `kind`, `polarity`, `source`, `triggers`, `detail` — or '' . */
  key: z.string(),
  /** What the line held there: the unknown code or value, the length, the line's start. */
  value: z.string(),
})

/** A lesson whose text the library (any status) or an earlier line of the same import already holds: left out, said. */
export const LessonImportSkipSchema = z.strictObject({ file: z.string(), line: z.int().positive() })

export const LessonImportAnswerSchema = z.strictObject({ imported: z.int().nonnegative(), skipped: z.array(LessonImportSkipSchema) })
export const LessonImportRefusalSchema = z.strictObject({ errors: z.array(LessonImportErrorSchema).min(1) })

export type LessonSourceKind = z.infer<typeof LessonSourceKindSchema>
export type LessonPolarity = z.infer<typeof LessonPolaritySchema>
export type LessonStatus = z.infer<typeof LessonStatusSchema>
export type Lesson = z.infer<typeof LessonSchema>
export type LessonEdit = z.infer<typeof LessonEditSchema>
export type LessonInput = z.infer<typeof LessonInputSchema>
export type LessonCreateRequest = z.infer<typeof LessonCreateRequestSchema>
export type LessonEditRequest = z.infer<typeof LessonEditRequestSchema>
export type LessonImpression = z.infer<typeof LessonImpressionSchema>
export type LessonImport = z.infer<typeof LessonImportSchema>
export type LessonImportError = z.infer<typeof LessonImportErrorSchema>
export type LessonImportSkip = z.infer<typeof LessonImportSkipSchema>
export type LessonImportAnswer = z.infer<typeof LessonImportAnswerSchema>
export type LessonImportRefusal = z.infer<typeof LessonImportRefusalSchema>
