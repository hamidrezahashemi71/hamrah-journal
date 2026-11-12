import type { Grade, GradeReason, RuleGrade } from '../schemas/grade.ts'
import type { DerivedTarget, LevelSource, PlanSources, SetupFamily } from '../schemas/plan-sources.ts'
import type { Derivation } from './derive.ts'

/**
 * **Where each figure of a built #plan came from** (PLAN-3 item 2, P2, D-838). Pure.
 *
 * Compared, never flagged: a figure equal to what the derivation gave carries the derivation's label; any other
 * figure is «دستی». So typing over a field flips its label, typing the derived figure back flips it back, and a figure
 * the form recomputed from one he typed is «دستی» too — it no longer came from the pack. Null — an empty field — has
 * no label; its reason (`Derivation.gaps`) is said instead.
 */
export type FigureSource =
  | { readonly from: 'LEVEL'; readonly source: LevelSource }
  | { readonly from: 'STOP'; readonly k_hundredths: number; readonly family: SetupFamily }
  | { readonly from: 'TARGET'; readonly target: DerivedTarget; readonly level: LevelSource | null }
  | { readonly from: 'PANEL' }
  | { readonly from: 'RULE'; readonly reason: GradeReason }
  | { readonly from: 'MANUAL' }
  /** The plan form's 1R target, following entry and stop until he types his own (UX-8 A3, D-978) — `target_rule`. */
  | { readonly from: 'AUTO_1R' }

export interface PlanFigures {
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
  readonly volume_lots_hundredths: number | null
  readonly grade: Grade | null
}

export interface FigureSources {
  readonly entry: FigureSource | null
  readonly stop: FigureSource | null
  readonly target: FigureSource | null
  readonly lots: FigureSource | null
  readonly grade: FigureSource | null
}

const MANUAL: FigureSource = { from: 'MANUAL' }

/** `derived` when the figure is the derivation's own, «دستی» when it is any other, nothing when the field is empty. */
function labelled(figure: number | string | null, derived: number | string | null | undefined, source: FigureSource): FigureSource | null {
  if (figure === null) return null
  return figure === derived ? source : MANUAL
}

export function sourcesOf(figures: PlanFigures, sources: PlanSources): FigureSources {
  const { level, stop, target } = sources
  return {
    entry: labelled(figures.entry_price_scaled, level?.scaled, level === null ? MANUAL : { from: 'LEVEL', source: level.source }),
    stop: labelled(figures.stop_price_scaled, stop?.scaled, stop === null ? MANUAL : { from: 'STOP', k_hundredths: stop.k_hundredths, family: sources.family }),
    target: labelled(figures.target_price_scaled, target?.scaled, target === null ? MANUAL : { from: 'TARGET', target, level: level?.source ?? null }),
    // The panel did not size (the guard not watching): the form's own Risk % sized it, as on any plan he types — no label.
    lots: sources.lots_hundredths === null ? null : labelled(figures.volume_lots_hundredths, sources.lots_hundredths, { from: 'PANEL' }),
    grade: labelled(figures.grade, sources.grade.rule, { from: 'RULE', reason: sources.grade.reason }),
  }
}

/** The stored derivation of a plan about to be created — what the form built, for `plan_sources`. */
export function planSourcesOf(derivation: Derivation, built: {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  readonly family: SetupFamily
  readonly atr_scaled: number | null
  readonly lots_hundredths: number | null
  readonly rule: RuleGrade
  readonly proposal: PlanSources['proposal']
}): PlanSources {
  return {
    symbol: built.symbol,
    direction: built.direction,
    atr_scaled: built.atr_scaled,
    family: built.family,
    level: derivation.level,
    structure_scaled: derivation.structure_scaled,
    stop: derivation.stop,
    target: derivation.target,
    lots_hundredths: built.lots_hundredths,
    grade: built.rule,
    proposal: built.proposal,
  }
}
