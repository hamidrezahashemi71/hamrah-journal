import { z } from 'zod'

import { DayEndNoteSchema, DayEndReasonSchema } from './day-end.ts'
import { DayClockSchema, DayPauseSchema } from './day-pause.ts'
import { NOT_ONE_LINE } from './one-line.ts'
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
export { NOT_ONE_LINE }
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

/**
 * What the header sends: the mood and his note, trimmed — `''` is none. The day is the route's, the instant the server's.
 * `from` says which question it answers (UX-9 item 2): the header's own press (the default) writes nothing for the mood
 * in force; «حالت الان؟» under a #result writes it again — that row, at its minute, is his answer, and closes the line.
 */
export const DayMoodInputSchema = z.strictObject({
  mood: MoodSchema,
  note: z.union([z.literal(''), MoodNoteSchema]),
  from: z.enum(['header', 'result']).default('header'),
})
export type DayMoodInput = z.input<typeof DayMoodInputSchema>

/** A day's moods as the header reads them: every row in the order set, and whether he may set another (as D-559). */
export const DayMoodsViewSchema = z.strictObject({
  day: LocalDaySchema,
  rows: z.array(DayMoodSchema),
  refused: z.enum(['NOT_TODAY', 'NO_CLOCK']).nullable(),
  /**
   * PAUSE-1 §2.8 (D-1125): the account's pauses whose span meets this day or the days either side — his own calendar days, by
   * instants, as a card's `occurred_at` is read (it may lie past its day) — for «در مکث باز شد». In the order they began.
   */
  pauses: z.array(DayPauseSchema),
})
export type DayMoodsView = z.infer<typeof DayMoodsViewSchema>

/**
 * **Today's two day rules for an account, as every view reads them** (GREEN-2, D-666): the broker day they are of —
 * null for a login whose clock was never measured — whether a mood of that day closed it (Q1, `moodGate`), and
 * whether the balance shows during it (G8, `balanceShown`). Read by the banner, the sizing panel and the veil alike.
 */
export const DayRulesTodaySchema = z.strictObject({
  day: LocalDaySchema.nullable(),
  /**
   * `silenced`: his «ساکت تا پایان روز» on R29's line for this broker day (UX-8 B1, D-981) — the banner is not drawn; the
   * gate still holds every send (S6), the size and the stats exactly as before. Silence hides the voice, never the gate.
   */
  gate: z.strictObject({ mood: MoodSchema, at: UtcInstantSchema, silenced: z.boolean() }).nullable(),
  balance_shown: z.boolean(),
  /** GREEN-3 D (D-683): «پایان روز» pressed on this broker day — why, when, his line. Null on a day not ended. */
  day_end: z.strictObject({ ended_by: DayEndReasonSchema, at: UtcInstantSchema, note: DayEndNoteSchema.nullable() }).nullable(),
  /** GREEN-3 B (D-685): the latest «از دست رفت», while his window after it is open (`missedUrgeOpen`). Null otherwise. */
  missed_urge: z.strictObject({ at: UtcInstantSchema }).nullable(),
  /** GREEN-3 A (D-686): the sizing panel's FIRST_TOUCH row, in his words — read from his day rules. */
  first_touch_warning: z.string(),
  /** PAUSE-1 (D-1119): «مکث» — the pause in force now, as its row holds it; null when none is (its time passing clears it). */
  pause: DayPauseSchema.nullable(),
  /** PAUSE-1: how many of his pending orders the journal removes if he stops the day now — E-6's own set (`awaitsDayGate`). */
  live_orders: z.int().nonnegative(),
  /**
   * PAUSE-1: the trading day's end and the clock its minutes are read on — from `dayEdgeOf`, the one function that names
   * `day` too, so the two never disagree. Null exactly when `day` is: no measured clock, no pause can start.
   */
  trading_day: z.strictObject({ ends_at: UtcInstantSchema, clock: DayClockSchema }).nullable(),
})
export type DayRulesToday = z.infer<typeof DayRulesTodaySchema>
