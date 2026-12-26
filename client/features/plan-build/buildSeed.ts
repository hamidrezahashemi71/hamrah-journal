import { alignmentOf, callsFor, currentContext, type Alignment } from '../../../shared/day-context/alignment.ts'
import { newsNear } from '../../../shared/day-context/weights.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { GuardStatus } from '../../../shared/live-guard/status.ts'
import { deriveAfterTrigger, derivePlan, familyOf, type Derivation } from '../../../shared/plan-build/derive.ts'
import type { PlanBuildFacts } from '../../../shared/plan-build/facts.ts'
import { gradeByRule } from '../../../shared/plan-build/grade.ts'
import { prepGradeOf } from '../../../shared/plan-build/prep-place.ts'
import { rulesOf } from '../../../shared/plan-build/rules.ts'
import { planSourcesOf } from '../../../shared/plan-build/sources.ts'
import type { Grade, RuleGrade } from '../../../shared/schemas/grade.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { SetupFamily } from '../../../shared/schemas/plan-sources.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { playSetupOf } from '../../../shared/setups/day-play.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { ceilingRead, lotsUnderCeiling } from '../live-guard/index.ts'
import { referenceWeights, weightFor, type WeightInputs } from '../day-context/weightInputs.ts'
import { sizingAnswer } from '../sizing/sizingAnswer.ts'

/**
 * **A whole #plan from one press** (PLAN-3 item 2, D-836, D-837). Pure: the server's facts, the side, and what the
 * sizing panel reads — out comes the plan form's seed, every figure the pack's or a named formula's, each one's source
 * kept in `plan_sources`. Nothing is saved: the owner's Ctrl+Enter is the save (the brief's out-of-scope).
 *
 *   entry, stop, target    `derivePlan` — the named level, structure ∓ k × ATR, the next level or a measured move;
 *                          a prep level's, the level alone — its stop and target after the trigger (PREP-1, R1)
 *   lots                   the sizing panel's own answer (`sizingAnswer`), weighted by the grade — «پنل»
 *   grade                  the rule's, from the day's context and the news — the size's one source
 *   rules                  by setup type (`rulesOf`), out by R7's end
 */
export interface BuildInputs {
  readonly accountId: string
  readonly settings: GuardSettings
  readonly weights: WeightInputs
  /** The guard's last status — the panel sizes only while it watches this account. */
  readonly guard: GuardStatus | null
  readonly instruments: readonly Instrument[]
}

const K_BY_FAMILY = { SP2L: 'stop_atr_sp2l_hundredths', BLSH: 'stop_atr_blsh_hundredths', TREND: 'stop_atr_trend_hundredths' } as const satisfies Record<SetupFamily, keyof GuardSettings>

export const kFor = (family: SetupFamily, settings: GuardSettings): number => settings[K_BY_FAMILY[family]]

/**
 * **What a plan is graded and sized from** (UX-10B, D-1019; his plan-mode rulings of 2026-11-18): a prep level's plan stays on
 * the day's reference — an adopted re-check left out of its grade, its weight and every fallback to the rule's grade; any
 * other plan, one built from an analysis card included, follows the call in force.
 */
export const sizingInputsOf = (inputs: BuildInputs, prepLevel: boolean): BuildInputs =>
  prepLevel ? { ...inputs, weights: referenceWeights(inputs.weights) } : inputs

/**
 * **The rule's grade of a plan now** (D-837): its side against the latest call **on its own symbol** (`callsFor`,
 * DAY-SYMBOLS-1, D-1222), and that symbol's news. One place for the three that ask — a built plan, a typed one, a shadow
 * signal's — so a plan is never graded by one symbol's structure and sized (`weightFor`) by another's.
 */
export function ruleNow(weights: WeightInputs, plan: { readonly symbol: string; readonly direction: 'LONG' | 'SHORT' }): { readonly alignment: Alignment; readonly grade: RuleGrade } {
  const ready = weights.state === 'ready'
  const alignment = alignmentOf(plan.direction, currentContext(ready ? callsFor(weights.calls, plan.symbol) : [])?.context ?? null)
  return { alignment, grade: gradeByRule(alignment, ready ? newsNear(plan.symbol, weights.newsActive).state : 'unknown') }
}

/**
 * The panel's lots for this position at this grade — null while the guard does not watch the account, or it sizes nothing, or
 * they pass the ceiling of a new plan (D-1256): the form then opens at the ceiling, or empty when there is no new plan.
 */
export function panelLots(inputs: BuildInputs, plan: SizedPlan): number | null {
  return panelSize(inputs, plan).lots
}

export interface SizedPlan {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  readonly entryScaled: number | null
  readonly stopScaled: number | null
  readonly targetScaled: number | null
  readonly grade: Grade | null
}

/** The same, and whether the panel did size it and the ceiling is what took the lots away. */
export function panelSize(inputs: BuildInputs, plan: SizedPlan): { readonly lots: number | null; readonly overCeiling: boolean } {
  const guard = inputs.guard
  if (guard === null || guard.state !== 'watching' || guard.account_id !== inputs.accountId || guard.sizing === null) return { lots: null, overCeiling: false }
  const weight = weightFor(inputs.weights, { direction: plan.direction, symbol: plan.symbol, drawdown: 'in-limit', grade: plan.grade })
  const instrument = definitionFor(inputs.instruments, plan.symbol)
  const answer = sizingAnswer({
    budget: guard.budget, sizing: guard.sizing, prop: guard.prop, propDrawdown: guard.prop_drawdown ?? null,
    symbol: plan.symbol, direction: plan.direction, instrument,
    entryScaled: plan.entryScaled, stopScaled: plan.stopScaled, targetScaled: plan.targetScaled,
    fixedExitPlan: false, setupRrMinHundredths: null, weightBp: weight?.applied_bp ?? null,
  })
  const sized = answer.size.state === 'sized' ? answer.size.volume_lots_hundredths : null
  const lots = lotsUnderCeiling(ceilingRead(guard, inputs.accountId, plan.symbol), sized, { ...plan, instrument })
  return { lots, overCeiling: sized !== null && lots === null }
}

export interface Built {
  readonly seed: CardSeed
  readonly derivation: Derivation
}

/**
 * **A prep level's plan opens with the day's play** (PLAY-1A; his Q4, D-992): the prep's PLAY_1 (a trend day) or
 * PLAY_2 (a range day) is the setup he marked «روز روند» or «روز رنج» (`playSetupOf`). Prep-born only — no other plan is
 * pre-filled, and with no setup marked the form asks him. A press of his to change it, as any chip.
 */
export function withPrepPlay(seed: CardSeed, facts: PlanBuildFacts, setups: readonly Setup[]): CardSeed {
  const setup = facts.after_trigger === null ? null : playSetupOf(facts.after_trigger.play, setups)
  return setup === null ? seed : { ...seed, setup_id: setup.id }
}

export function buildPlanSeed(facts: PlanBuildFacts, direction: 'LONG' | 'SHORT', given: BuildInputs, body: string): Built {
  const inputs = sizingInputsOf(given, facts.after_trigger !== null)
  const { alignment, grade: byRule } = ruleNow(inputs.weights, { symbol: facts.symbol, direction })
  // A prep level's plan on a day of his trend call: graded by where the level stands against the 09:30 close (UX-8 A4).
  const rule = prepGradeOf(byRule, facts, direction)
  const family = familyOf(null, alignment)
  // A prep level's plan (PREP-1, R1): the level is the entry; the stop and the target wait for the trigger.
  const derivation = facts.after_trigger !== null && facts.entry !== null ? deriveAfterTrigger(facts.entry, direction) : derivePlan(facts, { direction, kHundredths: kFor(family, inputs.settings) })
  // A prep level's plan (UX-8 A1, D-977): no figure in a box before the trigger — its text holds them, approximate, and
  // `plan_sources` still names the level. Typed after the trigger, the level's own figure reads as its source again.
  const entry = facts.after_trigger !== null ? null : (derivation.level?.scaled ?? null)
  const stop = derivation.stop?.scaled ?? null
  const target = derivation.target?.scaled ?? null
  // His own scenario's grade is his choice, as a press of the chip would be — the size follows it (D-837, D-844).
  const grade = facts.chosen_grade ?? rule.rule
  const lots = panelLots(inputs, { symbol: facts.symbol, direction, entryScaled: entry, stopScaled: stop, targetScaled: target, grade })
  const sources = planSourcesOf(derivation, { symbol: facts.symbol, direction, family, atr_scaled: facts.atr_scaled, lots_hundredths: lots, rule, proposal: facts.proposal })
  return {
    derivation,
    seed: {
      symbol: facts.symbol, direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target,
      // The panel's lots, and no percentage: the form works out what they risk (`openingDraft`'s volume replay).
      ...(lots === null ? {} : { volume_lots_hundredths: lots }),
      body, analysis_card_id: facts.analysis_card_id, grade, plan_sources: sources,
      // A prep level's plan waits for «تریگر زد» before it can be sent (UX-8 A2, D-978) — a fact of its create.
      ...(facts.after_trigger === null ? {} : { trigger_required: 1 as const }),
      ...rulesOf(family, derivation.structure_scaled, inputs.settings.allowed_to_minute),
    },
  }
}
