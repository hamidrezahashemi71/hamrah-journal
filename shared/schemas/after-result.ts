import { z } from 'zod'

import { MoodSchema } from './day-mood.ts'
import { EntryTriggerSchema } from './entry-trigger.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'
import { PlanAdherenceSchema } from './trade-review.ts'

/**
 * **What the questions after a result know of one closing result** (HOUG-1 items 1 + 6, D-1024) — derived on every
 * read from stored facts (`shared/after-result/answers.ts`), stored nowhere. No money: in-session he does not read P&L,
 * and the dialog is not the place a balance is veiled or shown.
 *
 * - `trade_card_id` — the position's first leg; `legs` — every leg, each with its own answers (UX-12 item 8, D-1094).
 * - `mood` / `adherence` / `trigger` — his answers, null while unanswered: the mood the day's, «طبق پلن؟» and the trigger
 *   the FIRST leg's (what the line under a result says, on every day as before). `trigger_asked` false: the trigger is not
 *   asked of this trade (a book play planned 15 minutes or more before the fill), and its null means nothing.
 */
/**
 * **One leg of the position, and its own answers** (UX-12 item 8, D-1094) — every leg takes the dialog's answer, so each
 * is named: its lots and the moment its own close happened (null when a netting close settled leg 1 only), «طبق پلن؟»
 * as its own `plan_adherence`, the trigger as its own `entry_triggers` row.
 */
export const AfterResultLegSchema = z.strictObject({
  trade_card_id: IdSchema,
  volume_lots_hundredths: z.int().positive().nullable(),
  closed_at: IsoInstantSchema.nullable(),
  adherence: PlanAdherenceSchema.nullable(),
  trigger: EntryTriggerSchema.nullable(),
})
export type AfterResultLeg = z.infer<typeof AfterResultLegSchema>

export const AfterResultFactSchema = z.strictObject({
  result_card_id: IdSchema,
  trade_card_id: IdSchema,
  /** Every leg, in leg order — the first is `trade_card_id`'s (UX-12 item 8). */
  legs: z.array(AfterResultLegSchema).min(1),
  /** The plan the first leg was made from (`from_plan_card_id`), so trades of one plan that close together are asked once. */
  plan_card_id: IdSchema.nullable(),
  day: LocalDaySchema,
  closed_at: IsoInstantSchema,
  symbol: z.string().nullable(),
  direction: DirectionSchema.nullable(),
  setup_id: z.string().nullable(),
  mood: MoodSchema.nullable(),
  adherence: PlanAdherenceSchema.nullable(),
  trigger: EntryTriggerSchema.nullable(),
  trigger_asked: z.boolean(),
})
export type AfterResultFact = z.infer<typeof AfterResultFactSchema>

/** The three questions, in the dialog's order. */
export const AFTER_RESULT_QUESTIONS = ['mood', 'adherence', 'trigger'] as const
export type AfterResultQuestion = (typeof AFTER_RESULT_QUESTIONS)[number]

/**
 * **Today's closing results still missing an answer** — `GET /api/after-result/accounts/:id/pending`, oldest first. `day`
 * is the header's day (null with no broker clock — nothing is asked then); an account in the simulator answers none (the
 * owner's D4).
 */
export const PendingResultsSchema = z.strictObject({
  day: LocalDaySchema.nullable(),
  results: z.array(AfterResultFactSchema),
})
export type PendingResults = z.infer<typeof PendingResultsSchema>
