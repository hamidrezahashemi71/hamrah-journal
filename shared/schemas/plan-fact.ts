import { z } from 'zod'

import { DirectionSchema, IdSchema, IsoInstantSchema, SymbolSchema } from './primitives.ts'

/**
 * **A day's plans as its facts keep them** — moved out of `day-facts.ts` whole, unchanged, when v9 needed room beside
 * v8 (GREEN-3). `day-facts.ts` re-exports every name, so no reader changed.
 */

const Count = z.int().nonnegative()

/** Whose analysis a plan was drawn from: his own, an AI's (named when the card names one), or no analysis at all. */
export const AnalysisSourceSchema = z.discriminatedUnion('how', [
  z.strictObject({ how: z.literal('none') }),
  z.strictObject({ how: z.literal('own') }),
  z.strictObject({ how: z.literal('ai'), source_id: IdSchema.nullable(), name: z.string().nullable() }),
])
export type AnalysisSource = z.infer<typeof AnalysisSourceSchema>

export const PlanStateSchema = z.enum(['filled', 'not_taken', 'closed', 'open'])
/** What became of a filled plan's trade. `not_read`: a close whose reason MetaTrader was never asked for. */
export const PlanOutcomeSchema = z.enum(['target', 'stop', 'other', 'mixed', 'open', 'not_read'])
export type PlanState = z.infer<typeof PlanStateSchema>
export type PlanOutcome = z.infer<typeof PlanOutcomeSchema>

export const PlanFactSchema = z.strictObject({
  card_id: IdSchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  group_id: IdSchema.nullable(),
  label: z.string().nullable(),
  state: PlanStateSchema,
  /** Null unless it filled. */
  outcome: PlanOutcomeSchema.nullable(),
  analysis_source: AnalysisSourceSchema,
})
export type PlanFact = z.infer<typeof PlanFactSchema>

/** The "analysis accuracy" row, one per source: of the plans drawn from it, how many filled, and what they came to. */
export const SourceAccuracySchema = z.strictObject({
  source: AnalysisSourceSchema,
  plans_n: Count,
  filled_n: Count,
  target_n: Count,
  stop_n: Count,
  /** Filled, and neither a clean target nor a clean stop: other, mixed, still open, or not read. */
  undecided_n: Count,
})

/** v9 (GREEN-3, D-688): a plan he marked «از دست رفت» is `missed` — before 0043 it read `open`. */
export const PlanStateV9Schema = z.enum([...PlanStateSchema.options, 'missed'])
export type PlanStateV9 = z.infer<typeof PlanStateV9Schema>
export const PlanFactV9Schema = z.strictObject({ ...PlanFactSchema.shape, state: PlanStateV9Schema })
export type PlanFactV9 = z.infer<typeof PlanFactV9Schema>
