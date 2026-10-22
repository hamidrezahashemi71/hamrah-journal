import { z } from 'zod'

import { NOT_ONE_LINE } from './one-line.ts'
import { IdSchema, LocalDaySchema, UtcInstantSchema } from './primitives.ts'

/**
 * **«پایان روز» — the day ended by his decision** (GREEN-3 D, JOURNAL_REVIEW §1 rule 4, migration 0043, D-683):
 * «پایان روز، تصمیم است نه اتفاق». One row per account and broker day; the next day has none, so the rollover clears it
 * by itself (as D-665). Each rule below is one the table holds too, under the name given (D-087).
 */

/** `day_end_reason_is_known` — why he ended it, in the strip's order. A fixed list, so a day can say how it ended. */
export const DAY_END_REASONS = ['TWO_TRADES', 'MOOD_GATE', 'TIME', 'MISSED_URGE', 'BUDGET', 'MANUAL'] as const
export const DayEndReasonSchema = z.enum(DAY_END_REASONS)
export type DayEndReason = z.infer<typeof DayEndReasonSchema>

export const DAY_END_NOTE_MAX = 120

/** `day_end_note_is_one_short_line`: 1–120 characters, no space at either end, no line break — as a mood's note. */
export const DayEndNoteSchema = z
  .string()
  .refine((text) => { const length = Array.from(text).length; return length >= 1 && length <= DAY_END_NOTE_MAX }, `expected 1 to ${String(DAY_END_NOTE_MAX)} characters`)
  .refine((text) => text === text.trim() && !NOT_ONE_LINE.test(text), 'expected one line with no space at either end')

/** One ended day, as the table holds it. */
export const DayEndSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  ended_at: UtcInstantSchema,
  ended_by: DayEndReasonSchema,
  end_note: DayEndNoteSchema.nullable(),
})
export type DayEnd = z.infer<typeof DayEndSchema>

/** What the strip sends: why, and his line trimmed — `''` is none. The day is the server's, the instant the server's. */
export const DayEndInputSchema = z.strictObject({ ended_by: DayEndReasonSchema, note: z.union([z.literal(''), DayEndNoteSchema]) })
export type DayEndInput = z.infer<typeof DayEndInputSchema>
