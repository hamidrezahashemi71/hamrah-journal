import { z } from 'zod'

import { ExitPriceScaleSchema } from './exit-facts.ts'
import { BrokerTimeSchema, IdSchema, IsoInstantSchema, ScaledPriceSchema } from './primitives.ts'
import { PositionTicketSchema } from './trade-review.ts'

/**
 * **A stop or target move of one position** (STOP-HIST-1, migration 0034, D-571): the value the recorder's `POSITION`
 * line says the position holds after the change. Never where it came from — a line holds the pair *now* (D-314), and the
 * value before is the previous row, or the #trade's initial stop for the first one, so the two cannot disagree.
 *
 * Each rule below is one the table holds too, under the name given — a restore inserts what this schema passed (D-087).
 */

/** `level_move_is_sl_or_tp`. */
export const LevelKindSchema = z.enum(['SL', 'TP'])
export type LevelKind = z.infer<typeof LevelKindSchema>

/** `level_move_source_is_known`: the live tick's read, or the owner's one-time `pnpm moves:backfill`. */
export const LevelMoveSourceSchema = z.enum(['RECORDER', 'BACKFILL'])
export type LevelMoveSource = z.infer<typeof LevelMoveSourceSchema>

/** `level_move_scale_is_a_power_of_ten`: the exit price's rule, the same nine powers of ten as 0024 writes out. */
export const LevelPriceScaleSchema = ExitPriceScaleSchema

/** One reading of the recorder, as `levelMoves` reads it — before it has an account, an id or a source. */
export const LevelReadingSchema = z.strictObject({
  position_ticket: PositionTicketSchema,
  broker_time: BrokerTimeSchema,
  level: LevelKindSchema,
  price_scale: LevelPriceScaleSchema,
  /** Null: the level was removed (the line read `0`). */
  to_scaled: ScaledPriceSchema.nullable(),
})
export type LevelReading = z.infer<typeof LevelReadingSchema>

/** One row, as the table holds it. */
export const LevelMoveSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  ...LevelReadingSchema.shape,
  source: LevelMoveSourceSchema,
  recorded_at: IsoInstantSchema,
})
export type LevelMove = z.infer<typeof LevelMoveSchema>
