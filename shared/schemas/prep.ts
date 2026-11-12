import { z } from 'zod'

import { BrokerSymbolSchema } from './deal.ts'
import { BrokerTimeSchema, IdSchema, IsoInstantSchema, LocalDaySchema, ScaledPriceSchema } from './primitives.ts'

/**
 * **The 09:30 prep the «Hamrah Prep» indicator computed** (migration 0061, PREP-1, D-938) — the row shapes of
 * `prep_runs` and `prep_levels`, held by the table's CHECKs and by these alike, so a restore that bypasses the
 * repository meets the same rules.
 */

/** The indicator's reading, by SIG-A's rule. A day it could not read writes no file, so there is no UNKNOWN. */
export const PrepLabelSchema = z.enum(['UP', 'DOWN', 'RANGE'])
export type PrepLabel = z.infer<typeof PrepLabelSchema>

/** The levels a run holds: the four a plan may be built on, the measured move, the round numbers either side. */
export const PREP_LEVEL_KINDS = ['PDH', 'PDL', 'OR-H', 'OR-L', 'MM', 'RN-ABOVE', 'RN-BELOW'] as const
export const PrepLevelKindSchema = z.enum(PREP_LEVEL_KINDS)
export type PrepLevelKind = z.infer<typeof PrepLevelKindSchema>

/** «ساخت #plan» on these only — MM and RN are targets and magnets, never an entry (PREP-1 item 3). */
export const TRADABLE_PREP_KINDS = ['PDH', 'PDL', 'OR-H', 'OR-L'] as const satisfies readonly PrepLevelKind[]
export type TradablePrepKind = (typeof TRADABLE_PREP_KINDS)[number]
export const isTradablePrepKind = (kind: PrepLevelKind): kind is TradablePrepKind => (TRADABLE_PREP_KINDS as readonly string[]).includes(kind)

export const PrepRunRowSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  symbol: BrokerSymbolSchema,
  label: PrepLabelSchema,
  ratio_bp: z.int().min(-10_000).max(10_000),
  move_atr_hundredths: z.int().nonnegative(),
  atr5_scaled: ScaledPriceSchema,
  atr1_scaled: ScaledPriceSchema,
  m5_bars: z.int().min(60),
  computed_at_broker: BrokerTimeSchema,
  imported_at: IsoInstantSchema,
  source: z.enum(['indicator']),
  card_id: IdSchema.nullable(),
  /** The 09:30 close the indicator froze its window on (UX-8 A4, 0068) — null for a file from before it wrote one, and in an older backup. */
  close_last_scaled: ScaledPriceSchema.nullable().default(null),
})
export type PrepRunRow = z.infer<typeof PrepRunRowSchema>
/** What a writer hands in — the close may be left out (a file or a backup from before 0068). */
export type PrepRunRowInput = z.input<typeof PrepRunRowSchema>

export const PrepLevelRowSchema = z.strictObject({
  run_id: IdSchema,
  kind: PrepLevelKindSchema,
  price_scaled: ScaledPriceSchema,
  touches_48h: z.int().nonnegative().nullable(),
}).refine((row) => isTradablePrepKind(row.kind) === (row.touches_48h !== null), 'touches go with the four tradable kinds, and only with them')
export type PrepLevelRow = z.infer<typeof PrepLevelRowSchema>
