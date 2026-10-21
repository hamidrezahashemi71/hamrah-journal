import { z } from 'zod'

import { IdSchema, LocalDaySchema, UtcInstantSchema } from './primitives.ts'

/**
 * **«حال و هوا» — the day's mood** (FIELD-1F, migration 0038, D-612): one of eight fixed moods, kept as every change he
 * made. The latest row of a day is its mood now; a day with no row is «ثبت نشده».
 *
 * Each rule below is one the table holds too, under the name given — a restore inserts what this schema passed (D-087).
 */

/** `day_mood_is_known` — in the picker's order. Never free text, so §7 can read moods beside results. */
export const MOODS = ['CALM', 'CONFIDENT', 'IMPATIENT', 'HESITANT', 'GREEDY', 'ANGRY', 'TIRED', 'BORED'] as const
export const MoodSchema = z.enum(MOODS)
export type Mood = z.infer<typeof MoodSchema>

export const MOOD_NOTE_MAX = 80

/**
 * `day_mood_note_is_one_short_line`: 1–80 characters, no space at either end, no line break or tab. None is null. Every
 * line break Unicode has is refused here, wider than the table's four (`data-integrity-reviewer`, D-619): a pasted U+2028
 * would split day.md's line — and every write passes this schema before the table.
 */
export const NOT_ONE_LINE = /[\0\t\n\r\v\f\u0085\u2028\u2029]/
export const MoodNoteSchema = z
  .string()
  .refine((text) => { const length = Array.from(text).length; return length >= 1 && length <= MOOD_NOTE_MAX }, `expected 1 to ${String(MOOD_NOTE_MAX)} characters`)
  .refine((text) => text === text.trim() && !NOT_ONE_LINE.test(text), 'expected one line with no space at either end')

/** One change, as the table holds it. */
export const DayMoodSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  at: UtcInstantSchema,
  mood: MoodSchema,
  note: MoodNoteSchema.nullable(),
})
export type DayMood = z.infer<typeof DayMoodSchema>

/** What the header sends: the mood and his note, trimmed — `''` is none. The day is the route's, the instant the server's. */
export const DayMoodInputSchema = z.strictObject({ mood: MoodSchema, note: z.union([z.literal(''), MoodNoteSchema]) })
export type DayMoodInput = z.infer<typeof DayMoodInputSchema>

/** A day's moods as the header reads them: every row in the order set, and whether he may set another (as D-559). */
export const DayMoodsViewSchema = z.strictObject({
  day: LocalDaySchema,
  rows: z.array(DayMoodSchema),
  refused: z.enum(['NOT_TODAY', 'NO_CLOCK']).nullable(),
})
export type DayMoodsView = z.infer<typeof DayMoodsViewSchema>

/**
 * **Today's two day rules for an account, as every view reads them** (GREEN-2, D-666): the broker day they are of —
 * null for a login whose clock was never measured — whether a mood of that day closed it (Q1, `moodGate`), and
 * whether the balance shows during it (G8, `balanceShown`). Read by the banner, the sizing panel and the veil alike.
 */
export const DayRulesTodaySchema = z.strictObject({
  day: LocalDaySchema.nullable(),
  gate: z.strictObject({ mood: MoodSchema, at: UtcInstantSchema }).nullable(),
  balance_shown: z.boolean(),
})
export type DayRulesToday = z.infer<typeof DayRulesTodaySchema>
