import { plannedRrHundredths } from '../risk.ts'
import { hasTwoParts, isBeyondFirst, secondHalfOf } from '../schemas/plan-parts.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { GateReason } from './gate-reason.ts'
import { planRiskMinor, type RiskGateFacts } from './risk-gate.ts'

/**
 * **What S1 and S2 ask of a plan's two halves, and each half's share of its risk** (PLAN-PARTS-2, D-1237; the plan's §P2). Pure.
 *
 * The halves are judged as ONE plan: S3, S4, S5 and S10 read the plan's total and are not touched by this file. Only what a half
 * must be on its own is here — its target, its lots, its R:R. Each function answers null for a one-target plan, and the row
 * function then takes the branch it always had.
 */
export interface PartsPlan {
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
  readonly volume_lots_hundredths: number | null
  /** The second half's target and the FIRST half's lots, both null on a one-target plan (`shared/schemas/plan-parts.ts`). */
  readonly target2_price_scaled: number | null
  readonly part1_lots_hundredths: number | null
}

/** The lot grid a half must sit on: the symbol's own, from the guard's last judging. */
export interface LotGrid {
  readonly min_lot: number
  readonly lot_step: number
}

/** The plan's symbol's own, undefined when the guard has not read it. */
export const lotGridOf = ({ plan, judged }: Pick<RiskGateFacts, 'plan' | 'judged'>): LotGrid | undefined => (
  plan.symbol === null ? undefined : judged?.facts.instruments.get(plan.symbol))

/**
 * S1's part of it: the second target beyond the first, then each half's lots — at or above the minimum lot, and a whole number of lot
 * steps — counted from zero, as `evenSplit`, the sizing and the EA count them: a half off that grid the EA would place smaller. Null when nothing is wrong. **An unknown grid refuses the send** (absent is
 * ✖, never ✓) and says nothing while the plan is written: with the guard off he could do nothing about it there.
 */
export function partsRefusal(plan: PartsPlan, grid: LotGrid | undefined, sending: boolean): GateReason | null {
  const { direction, target_price_scaled: first, target2_price_scaled: second } = plan
  if (second === null || direction === null || first === null) return null
  if (!isBeyondFirst(direction, first, second)) return { key: 'target2-side' }
  const halves = [[1, plan.part1_lots_hundredths], [2, secondHalfOf(plan)]] as const
  for (const [half, lots] of halves) {
    if (lots === null || lots <= 0) return { key: 'half-empty', half }
    if (grid === undefined) continue
    if (lots < grid.min_lot) return { key: 'half-below-min', half, lots_hundredths: lots, min_lot: grid.min_lot }
    if (grid.lot_step <= 0 || lots % grid.lot_step !== 0) return { key: 'half-off-step', half, lots_hundredths: lots, lot_step: grid.lot_step }
  }
  return grid === undefined && sending ? { key: 'no-facts' } : null
}

/** Each half's R:R on its own target, and the two weighted by their lots. */
export interface PartsRr {
  readonly first_hundredths: number
  readonly second_hundredths: number
  /** **Information only** (the plan's §P2): no gate reads it. Null while a half has no lots. */
  readonly average_hundredths: number | null
}

export function partsRr(plan: PartsPlan): PartsRr | null {
  const { entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: first, target2_price_scaled: second } = plan
  if (entry === null || stop === null || first === null || second === null) return null
  const one = plannedRrHundredths(entry, stop, first)
  const two = plannedRrHundredths(entry, stop, second)
  if (one === null || two === null) return null
  return { first_hundredths: one, second_hundredths: two, average_hundredths: averageOf(plan, Math.abs(first - entry), Math.abs(second - entry), Math.abs(entry - stop)) }
}

/** From the prices, not from the two rounded figures. */
function averageOf(plan: PartsPlan, reward1: number, reward2: number, distance: number): number | null {
  const lots1 = plan.part1_lots_hundredths
  const lots2 = secondHalfOf(plan)
  if (lots1 === null || lots2 === null || lots1 <= 0 || lots2 <= 0) return null
  return Math.round(((lots1 * reward1 + lots2 * reward2) * 100) / ((lots1 + lots2) * distance))
}

export interface RrMinimum {
  readonly value: number
  readonly source: 'setup' | 'account'
}

/**
 * S2's part of it: **each half on its own target against the minimum.** A half under it refuses the plan though the weighted
 * figure passes — judging the average would let through an order that alone he could not send. Null: not a two-target plan, or
 * its prices are not all there, and S2 answers as it always did.
 */
export function partsRrVerdict(plan: PartsPlan, min: RrMinimum | null): { readonly pass: boolean; readonly reason: GateReason } | null {
  const rr = partsRr(plan)
  if (rr === null) return null
  if (min === null) return { pass: true, reason: { key: 'rr-parts-unset', ...rr } }
  const pass = rr.first_hundredths >= min.value && rr.second_hundredths >= min.value
  return { pass, reason: { key: pass ? 'rr-parts-ok' : 'rr-parts-below', ...rr, min_hundredths: min.value, source: min.source } }
}

/**
 * **The plan's risk, parted between its halves so that they sum to it exactly**: the first half's own figure, then the plan's
 * less it. Each half's risk rounded on its own can sum to a few cents more or less than the plan's, and what the ledger's two rows
 * hold is what the day's room is counted from. Null: a one-target plan, or a risk nobody knows.
 */
export function riskOfHalves(facts: RiskGateFacts & { readonly plan: PartsPlan }, wholeMinor: number | null): readonly [number, number] | null {
  const { plan } = facts
  if (wholeMinor === null || !hasTwoParts(plan) || plan.part1_lots_hundredths === null) return null
  const first = planRiskMinor({ ...facts, plan: { ...plan, volume_lots_hundredths: plan.part1_lots_hundredths } })
  return first === null || first === 'unpriced' ? null : [first, wholeMinor - first]
}
