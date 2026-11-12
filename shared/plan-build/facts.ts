import { z } from 'zod'

import { ZONE_SOURCES } from '../ai/morning.ts'
import { GRADE_WHY_MAX, GradeSchema } from '../schemas/grade.ts'
import { LevelSourceSchema } from '../schemas/plan-sources.ts'
import { TRADABLE_PREP_KINDS } from '../schemas/prep.ts'
import { DirectionSchema, IdSchema, ScaledPriceSchema, SymbolSchema } from '../schemas/primitives.ts'

/**
 * **What the server read for «ساخت #plan»** (PLAN-3 item 2, `POST /api/accounts/:id/plan-build`, D-836). The wire.
 *
 * Facts only — every figure is a bar of the pack, read again at the press from MetaTrader's closed bars, and the saved
 * answer the button names, read again from the journal (never the page's copy). The page derives the plan from these
 * with `derivePlan`, so a change of side, grade or entry type in the form derives again without a second read.
 */
export const PackLevelSchema = z.strictObject({
  source: z.enum(ZONE_SOURCES),
  /** Touches, for a tested level; null for a day's or a session's extreme. */
  n: z.int().positive().nullable(),
  level: ScaledPriceSchema,
  low: ScaledPriceSchema,
  high: ScaledPriceSchema,
})
export type PackLevel = z.infer<typeof PackLevelSchema>

/** The level the entry is on, and its band — a candidate's, or the bar's own for a scenario price that is no candidate. */
export const EntryLevelSchema = z.strictObject({ source: LevelSourceSchema, scaled: ScaledPriceSchema, low: ScaledPriceSchema, high: ScaledPriceSchema })
export type EntryLevel = z.infer<typeof EntryLevelSchema>

export const PlanBuildFactsSchema = z.strictObject({
  symbol: SymbolSchema,
  price_scale: z.int().positive(),
  /** The scenario's side; null for a morning zone — his press says which. */
  direction: DirectionSchema.nullable(),
  /** ATR(14, M5): the mean high − low of the last 14 closed M5 bars. Null: fewer were closed. */
  atr_scaled: z.int().positive().nullable(),
  entry: EntryLevelSchema.nullable(),
  /** The scenario's entry as Claude wrote it, when no bar of the pack holds it — said beside the empty field. */
  refused_figure: z.string().nullable(),
  /** The pack's named levels now — what a target is chosen from. */
  candidates: z.array(PackLevelSchema),
  /** Claude's one-sentence grade, when its scenario proposed one — shown, never applied. */
  proposal: z.strictObject({ grade: GradeSchema, why: z.string().min(1).max(GRADE_WHY_MAX) }).nullable(),
  /**
   * **His own grade**, when the scenario is one he wrote in the card (UX-7 item 8, D-844) — the form opens on it as if
   * he had pressed that chip, the rule's grade said beside it. Never a `proposal`: that is Claude's, and stored as his.
   */
  chosen_grade: GradeSchema.nullable(),
  /** The scenario's trigger, as the plan's text. */
  trigger: z.string().nullable(),
  /** The #analysis the answer was saved as — the plan's `analysis_card_id`; null for an answer not saved. */
  analysis_card_id: IdSchema.nullable(),
  /**
   * **A prep level's plan** (PREP-1, the owner's ruling R1, D-941): the level is the entry, and the stop and the target
   * wait for the trigger — their rules go into the plan's text, the boxes stay empty («بعد از تریگر»). Null for every
   * other plan. `play` is the day's (PLAY-1 trend, PLAY-2 range); the figures are the indicator's, never recomputed.
   */
  after_trigger: z.strictObject({
    kind: z.enum(TRADABLE_PREP_KINDS),
    touches_48h: z.int().nonnegative(),
    play: z.enum(['PLAY_1', 'PLAY_2']),
    atr1_scaled: ScaledPriceSchema,
    atr5_scaled: ScaledPriceSchema,
    /** The measured move, on a trend day — the structural target, written beside 2R and never instead of it. */
    structural_scaled: ScaledPriceSchema.nullable(),
    /**
     * The run's four tradable levels (UX-8, D-977, D-979): a range day's opposite edge for the text's «ساختاری» line, and
     * where each level stands against the close for the grade.
     */
    levels: z.array(z.strictObject({ kind: z.enum(TRADABLE_PREP_KINDS), scaled: ScaledPriceSchema })),
    /** The close the indicator froze its window on (0068) — null for a run from a file written before it said one. */
    close_scaled: ScaledPriceSchema.nullable(),
  }).nullable(),
})
export type PlanBuildFacts = z.infer<typeof PlanBuildFactsSchema>

/** Why there are no facts: no such saved answer, no scenario or zone in it, or MetaTrader's bars not read. */
export const PLAN_BUILD_REFUSALS = ['NO_ANSWER', 'NO_SCENARIO', 'NO_LOGIN', 'NO_SYMBOL', 'NO_BARS', 'NO_PREP'] as const
export type PlanBuildRefusal = (typeof PLAN_BUILD_REFUSALS)[number]

/** The route's answer: the facts, or why there are none — never a half-read pack. */
export type PlanBuildAnswer =
  | { readonly ok: true; readonly facts: PlanBuildFacts }
  | { readonly ok: false; readonly reason: PlanBuildRefusal; readonly detail: string | null }

export const PlanBuildRequestSchema = z.union([
  z.strictObject({
    account_id: IdSchema,
    /** Claude's answer — the one a saved #analysis card was saved from, or the one in «گفت‌وگو». */
    message_id: IdSchema,
    /** The zone's place in the morning block; 0 for a chat scenario. */
    item: z.int().min(0).max(2),
  }),
  z.strictObject({
    account_id: IdSchema,
    /** A saved card holding a scenario he wrote himself (UX-7 item 8, D-843): its body is read, as an answer is. */
    card_id: IdSchema,
    item: z.literal(0),
  }),
  z.strictObject({
    account_id: IdSchema,
    /** The prep card «پرپ خودکار 09:30» (PREP-1): its run is read from the journal, never from the page. */
    prep_card_id: IdSchema,
    /** PDH, PDL, OR-H, OR-L — `TRADABLE_PREP_KINDS`' order. */
    item: z.int().min(0).max(TRADABLE_PREP_KINDS.length - 1),
  }),
])
export type PlanBuildRequest = z.infer<typeof PlanBuildRequestSchema>
