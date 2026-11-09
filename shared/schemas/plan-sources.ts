import { z } from 'zod'

import { beyond, bufferScaled, measuredMoveFrom, stopFrom } from '../plan-build/formulas.ts'
import { GRADE_WHY_MAX, GradeSchema, RuleGradeSchema } from './grade.ts'
import { DirectionSchema, ScaledPriceSchema, SymbolSchema, VolumeLotsSchema } from './primitives.ts'

/**
 * **What a built #plan was derived from, figure by figure** (PLAN-3 item 2, `cards.plan_sources`, 0051, D-838).
 *
 * Written once, with the plan, by the form «ساخت #plan» opened: the bar pack's ATR, the named level the entry is on,
 * the structure the stop sits behind, and each figure's rule with the value it gave. The card's own columns stay the
 * figures; a column that differs from its value here reads «دستی» (`shared/plan-build/sources.ts`) — compared, never
 * flagged, so typing the derived figure back makes it derived again.
 *
 * The side it was built for is kept here, not read from the card: a later edit of the plan's side must not make the
 * stored derivation read as a contradiction.
 */

/**
 * The bar pack's named levels, as a stored derivation names them — **a frozen copy, never the morning card's list**
 * (`data-integrity-reviewer`, PLAN-3): every read of a card parses this column, so a source renamed for the morning card
 * must not make a built plan unreadable. AI-1B's six, then the prep indicator's opening range (PREP-1, D-941) — a
 * later name is added here, never renamed. A prep plan's PDH and PDL are `PREV_DAY_*`: the same fact, by his day end.
 */
export const PACK_LEVEL_NAMES = ['PREV_DAY_HIGH', 'PREV_DAY_LOW', 'SESSION_HIGH', 'SESSION_LOW', 'TESTED_HIGH', 'TESTED_LOW', 'OR_HIGH', 'OR_LOW'] as const
export type PackLevelName = (typeof PACK_LEVEL_NAMES)[number]

/** A level of the bar pack by name, or another closed D1/H1 bar's high or low (a scenario's price that is no candidate). */
export const LEVEL_SOURCES = [...PACK_LEVEL_NAMES, 'PACK_BAR'] as const
export const LevelSourceSchema = z.enum(LEVEL_SOURCES)
export type LevelSource = z.infer<typeof LevelSourceSchema>

/** The stop's buffer by setup type (owner's ruling: SP2L by entry type, else the context — with TREND, range or against BLSH). */
export const SETUP_FAMILIES = ['SP2L', 'BLSH', 'TREND'] as const
export const SetupFamilySchema = z.enum(SETUP_FAMILIES)
export type SetupFamily = z.infer<typeof SetupFamilySchema>

export const K_HUNDREDTHS_MIN = 10
export const K_HUNDREDTHS_MAX = 500
export const KHundredthsSchema = z.int().min(K_HUNDREDTHS_MIN).max(K_HUNDREDTHS_MAX)

const TargetSchema = z.discriminatedUnion('rule', [
  /** The nearest level of the pack beyond the entry in the plan's direction. */
  z.strictObject({ rule: z.literal('NEXT_LEVEL'), source: z.enum(PACK_LEVEL_NAMES), scaled: ScaledPriceSchema }),
  /** None beyond it: the height from the nearest level on the losing side, projected once (`measuredMoveFrom`). */
  z.strictObject({ rule: z.literal('MEASURED_MOVE'), from: z.enum(PACK_LEVEL_NAMES), from_scaled: ScaledPriceSchema, scaled: ScaledPriceSchema }),
])
export type DerivedTarget = z.infer<typeof TargetSchema>

export const PlanSourcesSchema = z.strictObject({
  /** The side and the symbol it was built for — a card that is not on both is no longer this derivation's. */
  symbol: SymbolSchema,
  direction: DirectionSchema,
  /** ATR(14, M5): the mean high − low of the last 14 closed M5 bars (D-836). Null: fewer than 14 were closed. */
  atr_scaled: z.int().positive().nullable(),
  family: SetupFamilySchema,
  /** The named level the entry is on. Null: the scenario's price is in no bar of the pack — it did not enter the plan. */
  level: z.strictObject({ source: LevelSourceSchema, scaled: ScaledPriceSchema }).nullable(),
  /** The losing-side edge the stop sits behind and the invalidation is judged at. */
  structure_scaled: ScaledPriceSchema.nullable(),
  stop: z.strictObject({ k_hundredths: KHundredthsSchema, scaled: ScaledPriceSchema }).nullable(),
  target: TargetSchema.nullable(),
  /** The sizing panel's lots at the grade's weight, when it sized at all. */
  lots_hundredths: VolumeLotsSchema.nullable(),
  /** The rule's grade and why — his grade is the card's `grade`; equal, it reads «قاعده». */
  grade: RuleGradeSchema,
  /** Claude's one-sentence grade, when its scenario proposed one — kept beside the rule's, never applied. */
  proposal: z.strictObject({ grade: GradeSchema, why: z.string().min(1).max(GRADE_WHY_MAX) }).nullable(),
})
export type PlanSources = z.infer<typeof PlanSourcesSchema>

/**
 * **A stored derivation holds together** — the same arithmetic as the one that built it. A row a client fabricated, or
 * one hand-edited in a backup, that says «لبهٔ ناحیه + ATR×1.0» beside a stop that is not that, is refused rather than
 * shown with a label that lies.
 */
export function assertPlanSourcesHold(sources: PlanSources, ctx: z.RefinementCtx): void {
  const fail = (message: string): void => { ctx.addIssue({ code: 'custom', path: ['plan_sources'], message }) }
  const { direction, level, structure_scaled: structure, stop, target, atr_scaled: atr } = sources
  if (level === null && (structure !== null || stop !== null || target !== null)) fail('a derivation with no level derives nothing from it')
  if (structure !== null && level !== null && beyond(structure, level.scaled, direction)) fail('the structure is on the winning side of the level')
  if (stop !== null) {
    if (structure === null || atr === null) fail('a derived stop needs its structure and the ATR')
    else if (stop.scaled !== stopFrom(structure, bufferScaled(stop.k_hundredths, atr), direction)) fail('the stop is not the structure beyond by k × ATR')
  }
  if (target !== null && level !== null) {
    if (!beyond(target.scaled, level.scaled, direction)) fail('the target is not beyond the level')
    if (target.rule === 'MEASURED_MOVE' && target.scaled !== measuredMoveFrom(level.scaled, target.from_scaled)) fail('the target is not a measured move of its two levels')
  }
}
