import { z } from 'zod'

import { IdSchema, LocalDaySchema, UtcInstantSchema } from './primitives.ts'

/**
 * **What the day's first open decided about a plan left open from an earlier broker day** (`plan_sweeps`, migration
 * 0044; PLAN-SWEEP). A record of the decision only — the withdrawal and the mark are written by their own writers. The
 * sweep retired with UX-11 item 14 (D-1030); its rows did not: a backup carries them, a card's line and the review read
 * them, and the plans dataset keeps its `sweep_*` columns.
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
