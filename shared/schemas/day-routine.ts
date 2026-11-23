import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **The day's one routine fact — «آیین پیش‌بازار»** (migration 0062, SMB7-C, the owner's SMB7 item 6 and S2). One row per
 * account and broker day — the table's primary key — holding what he did of his pre-market routine:
 *
 *   prep_confirmed_at   his «تأیید پرپ», on the prep card or in the flow — once. PREP-1's `prep_runs.confirmed_at`
 *                       moved here (0062 absorbs it), so the press is one fact in one place
 *   strength            his read of a trend day — STRONG «قوی» / WEAK «ضعیف» (his plan-mode ruling R1, 2026-11-10);
 *                       null on a range day, or when he was never asked. Written with the finish
 *   no_trade_card_id    the #note the flow wrote his No-Trade line into — the link that makes it once
 *   finished_at         the flow's last step. **The routine is done exactly when this is set** — no second column
 *   skipped_steps       the steps he passed by, written with the finish and only with it: the morning card (MORNING)
 *                       and the five minutes' silence (SILENCE) are the two a finished routine may lack
 *
 * Never a gate (the SMB7 ruling): nothing reads it to allow or refuse anything. Each rule here is one the table holds
 * too, so a restore that bypasses the repository meets the same rules.
 */
export const SKIPPABLE_STEPS = ['MORNING', 'SILENCE'] as const
export const SkippableStepSchema = z.enum(SKIPPABLE_STEPS)
export type SkippableStep = z.infer<typeof SkippableStepSchema>

/** Each once, in the flow's order — so two finishes of one choice are byte-equal (the end moods' rule, 0041). */
const inFlowOrder = (steps: readonly SkippableStep[]): boolean =>
  steps.every((step, index) => index === 0 || SKIPPABLE_STEPS.indexOf(step) > SKIPPABLE_STEPS.indexOf(steps[index - 1] ?? step))

export const SkippedStepsSchema = z.array(SkippableStepSchema).refine(inFlowOrder, 'expected each skipped step once, in the flow’s order')

export const STRENGTHS = ['STRONG', 'WEAK'] as const
export const StrengthSchema = z.enum(STRENGTHS)
export type Strength = z.infer<typeof StrengthSchema>

export const DayRoutineRowSchema = z
  .strictObject({
    account_id: IdSchema,
    broker_day: LocalDaySchema,
    prep_confirmed_at: IsoInstantSchema.nullable(),
    strength: StrengthSchema.nullable(),
    no_trade_card_id: IdSchema.nullable(),
    finished_at: IsoInstantSchema.nullable(),
    skipped_steps: SkippedStepsSchema.nullable(),
  })
  // `day_routine_skips_with_the_finish` and `day_routine_strength_with_the_finish`.
  .refine((row) => (row.finished_at === null) === (row.skipped_steps === null), 'the skipped steps are written with the finish, and only with it')
  .refine((row) => row.strength === null || row.finished_at !== null, 'the strength is written with the finish')
export type DayRoutineRow = z.infer<typeof DayRoutineRowSchema>

/** Why the day takes no routine: not the current broker day, a clock never measured, or the simulator's account. */
export const RoutineRefusalSchema = z.enum(['NOT_TODAY', 'NO_CLOCK', 'SIM'])
export type RoutineRefusal = z.infer<typeof RoutineRefusalSchema>

/** What the day's top row reads: the day's row, and whether the day takes the routine at all. */
export const DayRoutineViewSchema = z.strictObject({
  day: LocalDaySchema,
  refused: RoutineRefusalSchema.nullable(),
  row: DayRoutineRowSchema.nullable(),
  /**
   * The broker's 10:30 that day as an instant, by the account's measured clock (UX-11 item 20, D-1081) — the offer keeps
   * its one visible cue until then. Null when the day is refused, or no clock is measured (an account with no login).
   */
  deadline_at: IsoInstantSchema.nullable(),
})
export type DayRoutineView = z.infer<typeof DayRoutineViewSchema>

/** «ثبت خط No-Trade»: his line, as he left it in the box. */
export const NO_TRADE_MAX = 500
export const NoTradeInputSchema = z.strictObject({
  body: z.string().refine((text) => text.trim().length > 0 && Array.from(text).length <= NO_TRADE_MAX, `expected 1 to ${String(NO_TRADE_MAX)} characters`),
})

/** The flow's last step: what he passed by, and his strength read (null on a range day). */
export const FinishInputSchema = z.strictObject({ skipped_steps: SkippedStepsSchema, strength: StrengthSchema.nullable() })
export type FinishInput = z.infer<typeof FinishInputSchema>

/** A write's answer: what it did — or that the day already had it, which it left as it was — and the row after it. */
export const RoutineWriteAnswerSchema = z.strictObject({
  outcome: z.enum(['WRITTEN', 'ALREADY']),
  row: DayRoutineRowSchema,
})
export type RoutineWriteAnswer = z.infer<typeof RoutineWriteAnswerSchema>
