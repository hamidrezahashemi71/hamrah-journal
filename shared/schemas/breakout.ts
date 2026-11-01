import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { IdSchema, IsoInstantSchema, ScaledPriceSchema } from './primitives.ts'

/**
 * **A #plan's or #trade's breakout snapshot** (BRK-1, migration 0054, D-867…D-872) — the DDL holds the same rules by
 * name; the create path, the pass and a restore all go through this.
 *
 * Written PENDING with the card (its moment, `as_of`, and the analysis link the journal set), filled ONCE by the pass
 * from closed bars, the calendar and the clock, and never changed. Every figure is a ratio, a count, a multiple of ATR or
 * a minute — never a price-unit threshold (RESEARCH_RULES R3); NULL is "not known", never a default. BRK-2's four
 * outcome columns ride in the same row; nothing writes them before BRK-2.
 */
export const BREAKOUT_LEVEL_SOURCES = ['PLAN_ENTRY', 'SWING', 'MAP', 'NONE'] as const
export const BreakoutLevelSourceSchema = z.enum(BREAKOUT_LEVEL_SOURCES)
export type BreakoutLevelSource = z.infer<typeof BreakoutLevelSourceSchema>

export const BREAKOUT_APPROACHES = ['SPIKE', 'CHANNEL', 'NONE'] as const
export const BreakoutApproachSchema = z.enum(BREAKOUT_APPROACHES)
export type BreakoutApproach = z.infer<typeof BreakoutApproachSchema>

export const BREAKOUT_SESSIONS = ['ASIA', 'LONDON_OPEN', 'LONDON', 'NY_OPEN', 'NY', 'OTHER'] as const
export const BreakoutSessionSchema = z.enum(BREAKOUT_SESSIONS)
export type BreakoutSession = z.infer<typeof BreakoutSessionSchema>

export const BREAKOUT_OUTCOMES = ['NO_TRIGGER', 'FAILED', 'FOLLOWED', 'STOPPED'] as const
export const BreakoutOutcomeSchema = z.enum(BREAKOUT_OUTCOMES)
export type BreakoutOutcome = z.infer<typeof BreakoutOutcomeSchema>

const BP = 10_000
const CountSchema = z.int().nonnegative()

/** What the pass computes — every one NULL when its input is missing. */
export const BreakoutFiguresSchema = z.strictObject({
  brk_level_scaled: ScaledPriceSchema.nullable(),
  brk_level_source: BreakoutLevelSourceSchema.nullable(),
  brk_touch_count: CountSchema.nullable(),
  brk_compression_bp: CountSchema.nullable(),
  brk_overlap_bp: z.int().min(0).max(BP).nullable(),
  brk_approach: BreakoutApproachSchema.nullable(),
  /** Signed: + closes in the card's direction, − against. */
  brk_bar_body_bp: z.int().min(-BP).max(BP).nullable(),
  brk_bar_size_bp: CountSchema.nullable(),
  brk_room_r_hundredths: CountSchema.nullable(),
  brk_session: BreakoutSessionSchema.nullable(),
  /** Signed: − the event is still ahead, + it has passed. */
  brk_news_minutes: z.int().nullable(),
  brk_atr_scaled: ScaledPriceSchema.nullable(),
})
export type BreakoutFigures = z.infer<typeof BreakoutFiguresSchema>

export const NO_FIGURES: BreakoutFigures = {
  brk_level_scaled: null, brk_level_source: null, brk_touch_count: null, brk_compression_bp: null, brk_overlap_bp: null,
  brk_approach: null, brk_bar_body_bp: null, brk_bar_size_bp: null, brk_room_r_hundredths: null, brk_session: null,
  brk_news_minutes: null, brk_atr_scaled: null,
}

export const BreakoutSnapshotSchema = z.strictObject({
  card_id: IdSchema,
  account_id: IdSchema,
  /** The moment the snapshot describes: a plan's save (or a MetaTrader order's own instant), a trade's entry. */
  as_of: IsoInstantSchema,
  /** The scale the prices were read at — set with the figures, so a level prints at its own scale for good. */
  price_scale: PriceScaleSchema.nullable(),
  /** The #analysis the journal linked by itself when the plan was saved (ruling 4) — the «خودکار» line's record. */
  auto_analysis_card_id: IdSchema.nullable(),
  ...BreakoutFiguresSchema.shape,
  brk_computed_at: IsoInstantSchema.nullable(),
  brk_outcome: BreakoutOutcomeSchema.nullable(),
  brk_outcome_at: IsoInstantSchema.nullable(),
  brk_mfe_r_hundredths: z.int().nullable(),
  brk_atr_at_stamp_scaled: ScaledPriceSchema.nullable(),
}).superRefine((row, context) => {
  const say = (message: string): void => { context.addIssue({ code: 'custom', message }) }
  const figures = Object.keys(NO_FIGURES) as (keyof BreakoutFigures)[]
  if (row.brk_computed_at === null && (row.price_scale !== null || figures.some((key) => row[key] !== null))) say('a pending snapshot holds no figure')
  const levelled = row.brk_level_source !== null && row.brk_level_source !== 'NONE'
  if (levelled !== (row.brk_level_scaled !== null)) say('a level goes with a source that names one')
  if (row.brk_touch_count !== null && row.brk_level_scaled === null) say('touches are counted at a level')
  if (row.brk_level_scaled !== null && row.price_scale === null) say('a price is read at its scale')
  if ((row.brk_atr_scaled !== null || row.brk_atr_at_stamp_scaled !== null) && row.price_scale === null) say('ATR is read at its scale')
  if ((row.brk_outcome === null) !== (row.brk_outcome_at === null)) say('an outcome goes with its instant')
  // BRK-2 (D-879, `data-integrity-reviewer` m2) — held here, not in 0054's DDL: a backup's damaged row is refused on restore.
  if (row.brk_outcome !== null && row.brk_computed_at === null) say('a pending snapshot holds no outcome')
  if (row.brk_outcome === null && (row.brk_mfe_r_hundredths !== null || row.brk_atr_at_stamp_scaled !== null)) say('an outcome\'s figures go with it')
  if (row.auto_analysis_card_id === row.card_id) say('a card is not linked to itself')
})
export type BreakoutSnapshot = z.infer<typeof BreakoutSnapshotSchema>
