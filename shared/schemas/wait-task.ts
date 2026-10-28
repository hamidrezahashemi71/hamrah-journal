import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **«فهرست انتظار» — one task of the waiting list** (WAIT-1, migration 0047, D-785). The DDL holds the same rules by
 * name; every write, a restore's included, passes this schema first.
 *
 * TODO → DOING («شروع») → DONE («تمام»); TODO or DOING → SKIPPED («رد», to the bottom), and a skipped task is started
 * again like any other. `started_at` is set exactly while DOING or DONE — the countdown reads it, so a reload never
 * starts the minutes again; `done_at` exactly while DONE — what the day review counts. Kinds are a plain list, not the
 * card-kind registry: they colour nothing and decide nothing.
 */
export const WAIT_KINDS = ['PROJECT', 'STUDY', 'BODY', 'LIFE', 'NONE'] as const
export const WaitKindSchema = z.enum(WAIT_KINDS)
export const WaitStatusSchema = z.enum(['TODO', 'DOING', 'DONE', 'SKIPPED'])

export const WAIT_TITLE_MAX = 80
export const WAIT_NOTE_MAX = 2000
export const WAIT_MINUTES = { min: 5, max: 30 } as const

/** `wait_task_title_is_short`: 1–80 characters, not blank. */
export const WaitTitleSchema = z
  .string()
  .refine((text) => text.trim().length >= 1 && Array.from(text).length <= WAIT_TITLE_MAX, `expected 1 to ${String(WAIT_TITLE_MAX)} characters`)

export const WaitMinutesSchema = z.int().min(WAIT_MINUTES.min).max(WAIT_MINUTES.max)

const hasItsTimes = (row: { status: string; started_at: string | null; done_at: string | null }): boolean =>
  (row.status === 'DOING' || row.status === 'DONE') === (row.started_at !== null) && (row.status === 'DONE') === (row.done_at !== null)

export const WaitTaskSchema = z
  .strictObject({
    id: IdSchema,
    account_id: IdSchema.nullable(),
    title: WaitTitleSchema,
    note: z.string().max(WAIT_NOTE_MAX),
    kind: WaitKindSchema,
    minutes: WaitMinutesSchema,
    status: WaitStatusSchema,
    order_index: z.int(),
    created_at: IsoInstantSchema,
    started_at: IsoInstantSchema.nullable(),
    // His offset, never 'Z' (`wait_task_done_at_is_his_instant`): the review counts it by its first ten characters.
    done_at: IsoInstantSchema.regex(/[+-]\d{2}:\d{2}$/, 'his offset, never Z').nullable(),
  })
  .refine(hasItsTimes, 'a started task has its start, and a done one its end')

/** What the box sends to add a task, or to change one: his words, its kind and its minutes. */
export const WaitTaskInputSchema = z.strictObject({
  title: WaitTitleSchema,
  note: z.string().max(WAIT_NOTE_MAX),
  kind: WaitKindSchema,
  minutes: WaitMinutesSchema,
})

/** «شروع»: whether its end rings, through FIELD-1C's reminders. */
export const WaitStartSchema = z.strictObject({ remind: z.boolean() })

/** A drag's result: every task of the list, in its new order. */
export const WaitOrderSchema = z.strictObject({ ids: z.array(IdSchema).min(1) })

export type WaitKind = z.infer<typeof WaitKindSchema>
export type WaitStatus = z.infer<typeof WaitStatusSchema>
export type WaitTask = z.infer<typeof WaitTaskSchema>
export type WaitTaskInput = z.infer<typeof WaitTaskInputSchema>
