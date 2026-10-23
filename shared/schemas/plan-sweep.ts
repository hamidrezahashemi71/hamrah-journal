import { z } from 'zod'

import { IdSchema, LocalDaySchema, UtcInstantSchema } from './primitives.ts'

/**
 * **What the day's first open decided about a plan left open from an earlier broker day** (`plan_sweeps`, migration
 * 0044; PLAN-SWEEP). A record of the decision only — the withdrawal and the mark are written by their own writers.
 */
export const SWEEP_CHOICES = ['WITHDRAWN', 'MISSED', 'KEPT'] as const
export const SweepChoiceSchema = z.enum(SWEEP_CHOICES)
export type SweepChoice = z.infer<typeof SweepChoiceSchema>

export const SweepActorSchema = z.enum(['owner', 'system'])
export type SweepActor = z.infer<typeof SweepActorSchema>

export const PlanSweepSchema = z.strictObject({
  card_id: IdSchema,
  account_id: IdSchema,
  /** The broker day the decision was made on — today's, not the plan's. */
  broker_day: LocalDaySchema,
  choice: SweepChoiceSchema,
  actor: SweepActorSchema,
  at: UtcInstantSchema,
})
export type PlanSweep = z.infer<typeof PlanSweepSchema>

/** What the dialog sends: one choice for every plan it listed — a plan left out is a refusal, never "unchanged". */
export const SweepInputSchema = z.strictObject({
  choices: z.array(z.strictObject({ card_id: IdSchema, choice: SweepChoiceSchema })).min(1),
})
export type SweepInput = z.infer<typeof SweepInputSchema>

/** One plan the dialog lists — its levels as the card holds them, and the broker day it belongs to. */
export interface StalePlan {
  readonly card_id: string
  readonly plan_day: string
  readonly symbol: string | null
  readonly direction: 'LONG' | 'SHORT' | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
  readonly price_scale: number | null
}
