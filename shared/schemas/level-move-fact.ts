import { z } from 'zod'

import { LevelKindSchema, LevelPriceScaleSchema } from './level-move.ts'
import { BrokerTimeSchema, ScaledPriceSchema } from './primitives.ts'

/**
 * One step of a position's stop or target after its initial value (STOP-HIST-1; v4 of the day's facts, `day-facts.ts`):
 * the level, at its own scale, and the broker's minute it moved — or `gap`, a move only the pair at close knows of, with
 * no time. Null price: removed. Moved out of `day-facts.ts` unchanged when v7 needed its room (GREEN-1).
 */
export const LevelMoveFactSchema = z.strictObject({
  level: LevelKindSchema,
  broker_time: BrokerTimeSchema.nullable(),
  price_scaled: ScaledPriceSchema.nullable(),
  price_scale: LevelPriceScaleSchema,
  widened: z.boolean(),
  gap: z.boolean(),
})
export type LevelMoveFact = z.infer<typeof LevelMoveFactSchema>
