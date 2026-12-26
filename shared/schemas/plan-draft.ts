import { z } from 'zod'

import { DirectionSchema, IdSchema, LocalDaySchema, ScaledPriceSchema, SymbolSchema, VolumeLotsSchema } from './primitives.ts'
import { PLAN_PARTS_PAYLOAD } from './plan-parts.ts'
import { SetupIdSchema } from './setup.ts'

/**
 * **A plan as the form holds it now, unsaved** (PLAN-2 item 3) — what the form's live gate rows are judged on. Every
 * position column may still be empty: a plan is often words first. `card_id` is the card being edited, null for a new
 * one. Nothing is written from it; it is the body of a read.
 */
export const PlanDraftSchema = z.strictObject({
  account_id: IdSchema,
  card_id: IdSchema.nullable(),
  day: LocalDaySchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  entry_price_scaled: ScaledPriceSchema.nullable(),
  stop_price_scaled: ScaledPriceSchema.nullable(),
  target_price_scaled: ScaledPriceSchema.nullable(),
  volume_lots_hundredths: VolumeLotsSchema.nullable(),
  setup_id: SetupIdSchema.nullable(),
  ...PLAN_PARTS_PAYLOAD, // the second target and the first half (PLAN-PARTS-2): S1 and S2 judge each half
})
export type PlanDraft = z.infer<typeof PlanDraftSchema>
