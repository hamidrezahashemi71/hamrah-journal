import { z } from 'zod'

import { DayEndNoteSchema, DayEndReasonSchema } from './day-end.ts'
import { EntryTypeSchema } from './entry-type.ts'
import { ExitWhySchema } from './exit-why.ts'
import { HypoOutcomeSchema } from './missed-facts.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, SymbolSchema, UtcInstantSchema } from './primitives.ts'

/**
 * **What v9 of a day's facts adds** (GREEN-3, D-688): the setups he missed and what they would have done, how the day's
 * results were closed, and how the day ended. In a file of its own because `day-facts.ts` sits on the ~250 rule.
 *
 * The day's own facts only — no history, no rate across days (scope-warden, GREEN-3): every figure with its `n`.
 */

const Count = z.int().nonnegative()

/** One plan he marked «از دست رفت», and its verdict — null while unread (no bars yet, or the day still running). */
export const MissedRowSchema = z.strictObject({
  card_id: IdSchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  entry_type: EntryTypeSchema.nullable(),
  missed_at: UtcInstantSchema,
  outcome: HypoOutcomeSchema.nullable(),
})
export type MissedRow = z.infer<typeof MissedRowSchema>

/** «ستاپ‌های از دست‌رفته: ۲ — ۱ به هدف، ۱ نامعلوم». */
export const MissedFactSchema = z.strictObject({
  n: Count,
  target_n: Count,
  stop_n: Count,
  neither_n: Count,
  ambiguous_n: Count,
  unread_n: Count,
  rows: z.array(MissedRowSchema),
})
export type MissedFact = z.infer<typeof MissedFactSchema>

/**
 * The day's results by why they were closed (`exitWhyOf`: his reason, else MetaTrader's), each reason present once, in
 * the chips' order; `unread_n` the results no reason was read for. «خروج طبق قانون» and «خروج احساسی» are the brief's two
 * sums (`EXITS_BY_RULE`, `EXITS_EMOTIONAL`).
 */
export const ExitsFactSchema = z.strictObject({
  n: Count,
  by_reason: z.array(z.strictObject({ reason: ExitWhySchema, n: z.int().positive() })),
  unread_n: Count,
  by_rule_n: Count,
  emotional_n: Count,
})
export type ExitsFact = z.infer<typeof ExitsFactSchema>

/** «پایان روز», as he pressed it — null on a day he did not end. */
export const DayEndFactSchema = z.strictObject({ ended_by: DayEndReasonSchema, at: UtcInstantSchema, note: DayEndNoteSchema.nullable() }).nullable()
export type DayEndFact = z.infer<typeof DayEndFactSchema>
