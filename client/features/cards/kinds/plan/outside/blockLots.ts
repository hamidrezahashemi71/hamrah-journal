import { lotsRule, type LotsAnswer } from '../../../../../../shared/plan-outside/lots-rule.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { initialDraft, type RiskDefault } from '../../../risk/defaultRisk.ts'
import { volumeForRecordedRisk } from '../../../risk/recompute.ts'
import type { RiskDraft } from '../../../risk/types.ts'
import type { CardSeed } from '../../types.ts'

/**
 * **R3 on the plan form: a block's lots only lower the journal's own size** (SCAN-2, D-1267) — pure, over `lotsRule`. What the
 * form opens with, and what each render does while he has not touched the size.
 */

/** What the journal itself sizes this plan at now: the ceiling's lots, or the default's when no ceiling is read. Null: none, or not known. */
export function journalLots(at: RiskDefault, plan: Pick<RiskDraft, 'direction' | 'entryScaled' | 'stopScaled'>, instrument: Instrument | null, balanceMinor: number | null): number | null {
  if (instrument === null) return null
  const draft = { ...initialDraft(plan.direction, at.bp), entryScaled: plan.entryScaled, stopScaled: plan.stopScaled }
  return volumeForRecordedRisk(draft, { instrument, balanceMinor, budgetMinor: at.ceiling?.budgetMinor ?? null })
}

type SeededParts = Pick<Card, 'symbol' | 'target2_price_scaled' | 'part1_lots_hundredths' | 'volume_lots_hundredths'>

export interface Opened {
  /** The seed the position opens with: with the lots that apply, or as it was where the form opens at the ceiling's by itself. */
  readonly seed: CardSeed | undefined
  /** The second target and its half, as `useTargetTwo` holds a saved plan's; undefined when no block gave one. */
  readonly parts: SeededParts | undefined
  /** The size cannot be parted into two halves: the plan opens with one target. */
  readonly oneTarget: boolean
}

/**
 * Worked out before the first render, so a form that only opened holds nothing he has to be asked about. The journal's size is left
 * to the form where the ceiling is read: it opens at it and follows it. Where it is not known the form fills no lots from prices
 * alone, so the journal's own go in here — the box and the line under it say one thing.
 */
export function openedOnBlock(seed: CardSeed | undefined, instrument: Instrument | null, at: RiskDefault, balanceMinor: number | null): Opened {
  const terms = seed?.outsideTerms
  if (seed === undefined || terms === undefined) return { seed, parts: undefined, oneTarget: false }
  const second = seed.target2_price_scaled ?? null
  const plan = { direction: seed.direction ?? 'LONG', entryScaled: seed.entry_price_scaled ?? null, stopScaled: seed.stop_price_scaled ?? null } as const
  const answer = instrument === null ? null : lotsRule(terms.lots, journalLots(at, plan, instrument, balanceMinor), instrument, second !== null)
  const total = answer?.total ?? null
  return {
    seed: total !== null && (answer?.by === 'BLOCK' || at.ceiling === undefined) ? { ...seed, volume_lots_hundredths: total } : seed,
    parts: second === null ? undefined : { symbol: seed.symbol ?? null, target2_price_scaled: second, part1_lots_hundredths: answer?.first ?? null, volume_lots_hundredths: total },
    oneTarget: answer?.tooSmall === true,
  }
}

/**
 * **The default the rule reads: as it is now, or the last one that had a ceiling when the guard stops saying it** — the form's own
 * rule (`followDefault`): one failed read never lifts the lots to 1.00 %.
 */
export const standingDefault = (was: RiskDefault, now: RiskDefault): RiskDefault =>
  was.ceiling !== undefined && now.ceiling === undefined && was.symbol === now.symbol ? was : now

export type LotsStep = { readonly to: 'STAY' | 'JOURNAL' } | { readonly to: 'LOTS'; readonly lots: number }

/**
 * What the size does now, while it is not his: the block's lots when they are the lower, else the journal's own size, which the
 * form follows by itself once it stands there. With no price to size by, it stays as it is. It ends after one step.
 */
export function stepOf(answer: LotsAnswer, now: { readonly proposes: boolean; readonly atDefault: boolean; readonly canFollow: boolean; readonly lots: number | null }): LotsStep {
  if (!now.proposes) return { to: now.atDefault || !now.canFollow ? 'STAY' : 'JOURNAL' }
  if (answer.total === null) return { to: 'STAY' }
  if (answer.by === 'JOURNAL' && now.atDefault) return { to: 'STAY' }
  if (answer.by === 'JOURNAL' && now.canFollow) return { to: 'JOURNAL' }
  return now.lots === answer.total ? { to: 'STAY' } : { to: 'LOTS', lots: answer.total }
}

/** The line under the lots: the block's figure, the journal's, and whose is on the form. */
export interface LotsSaid {
  /** Its lots, or its two halves; null when it names none. */
  readonly block: readonly number[] | null
  readonly journal: number | null
  readonly applied: 'BLOCK' | 'JOURNAL' | 'HIS' | 'NONE'
  /** The block's second target, when the size is too small for two halves. */
  readonly unused: number | null
}
