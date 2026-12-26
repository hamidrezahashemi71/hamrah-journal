import { plannedRrHundredths } from '../../../../../../shared/risk.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import { secondHalfOf } from '../../../../../../shared/schemas/plan-parts.ts'
import type { CopyField } from '../../../risk/clipboardValue.ts'

/** One half of a two-target plan, as its card says it: its lots, its own target, and what that target pays for the stop. */
export interface PlanHalf {
  readonly half: 1 | 2
  readonly lots: number
  readonly targetScaled: number
  readonly rrHundredths: number | null
}

type Plan = Pick<Card, 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled' | 'volume_lots_hundredths' | 'target2_price_scaled' | 'part1_lots_hundredths'>

/** Both halves of a two-target plan; none on a one-target plan (PLAN-PARTS-2, D-1236). Pure. */
export function halvesOf(plan: Plan): readonly PlanHalf[] {
  const { entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: first, target2_price_scaled: second, part1_lots_hundredths: part1 } = plan
  const part2 = secondHalfOf(plan)
  if (first === null || second === null || part1 === null || part2 === null) return []
  const rr = (target: number): number | null => (entry === null || stop === null ? null : plannedRrHundredths(entry, stop, target))
  return [
    { half: 1, lots: part1, targetScaled: first, rrHundredths: rr(first) },
    { half: 2, lots: part2, targetScaled: second, rrHundredths: rr(second) },
  ]
}

/**
 * **Whether the card's own figure may be copied**: every figure of a one-target plan; of a two-target plan the entry and the
 * stop alone, which both halves share — its total lots and its first target are no order of his (D-1249). Pure.
 */
export function figureIsCopied(plan: Plan, field: CopyField): boolean {
  return halvesOf(plan).length === 0 || field === 'entry' || field === 'stop'
}

/**
 * **The orders a plan is typed into MetaTrader as**: the plan itself, or one per half — its own lots at its own target. Its
 * strip copied whole would otherwise put the total at the first target.
 */
export function ordersOfPlan(card: Card): readonly Card[] {
  const halves = halvesOf(card)
  return halves.length === 0 ? [card] : halves.map((half) => ({ ...card, volume_lots_hundredths: half.lots, target_price_scaled: half.targetScaled }))
}
