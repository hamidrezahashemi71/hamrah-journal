import { z } from 'zod'

import { ScaledPriceSchema, type Direction } from './primitives.ts'

/**
 * **A #plan's second target, and how its volume is parted between the two** (PLAN-PARTS-2, migration 0096, D-1235): one
 * plan, one entry, one stop, one expiry — and two halves, each its own order at its own target. Each rule below is one the
 * table holds too (D-087).
 *
 * - **`target2_price_scaled`** — the second half's target; the first half's is `target_price_scaled`. Beyond it: above it
 *   on a LONG, below it on a SHORT.
 * - **`part1_lots_hundredths`** — the FIRST half's lots. `volume_lots_hundredths` stays the plan's TOTAL, so every reader
 *   of a plan's risk is unchanged; the second half is the total less this, and is never stored (`secondHalfOf`).
 *
 * Both or neither: null and null is a one-target plan, which is every plan written before 0096. Both are his — in the
 * create and the patch, tracked by the card's history. A #plan's alone: never in `POSITION_COLUMNS`, which a #trade shares.
 */
export const PLAN_PARTS_COLUMNS = ['target2_price_scaled', 'part1_lots_hundredths'] as const

/** As the row and a #plan's payload declare them: null on everything written before 0096 (D-074). */
export const PLAN_PARTS_PAYLOAD = {
  target2_price_scaled: ScaledPriceSchema.nullable().default(null),
  part1_lots_hundredths: z.int().positive().nullable().default(null),
}

export interface PlanParts {
  readonly direction: Direction | null
  readonly target_price_scaled: number | null
  readonly volume_lots_hundredths: number | null
  readonly target2_price_scaled: number | null
  readonly part1_lots_hundredths: number | null
}

/** Whether a plan has two targets — the one question every reader of a plan's halves asks first. */
export const hasTwoParts = (plan: Pick<PlanParts, 'target2_price_scaled'>): boolean => plan.target2_price_scaled !== null

/** Whether a second target is on the far side of the first, for the plan's side (`card_target2_is_beyond_the_first`). */
export const isBeyondFirst = (direction: Direction, first: number, second: number): boolean => (direction === 'LONG' ? second > first : second < first)

/** The second half's lots: the total less the first half's. Null on a one-target plan. */
export function secondHalfOf(plan: Pick<PlanParts, 'volume_lots_hundredths' | 'part1_lots_hundredths'>): number | null {
  return plan.volume_lots_hundredths === null || plan.part1_lots_hundredths === null ? null : plan.volume_lots_hundredths - plan.part1_lots_hundredths
}

/**
 * **The first half a plan opens on** (D-1236): the second half is the total's half rounded DOWN to the lot step, the first the
 * rest — an odd lot rides to the nearer target. Null when nothing is left for a second half, or there is no total yet.
 */
export function evenSplit(totalHundredths: number | null, lotStep: number): number | null {
  if (totalHundredths === null) return null
  const second = Math.floor(totalHundredths / (2 * lotStep)) * lotStep
  return second <= 0 ? null : totalHundredths - second
}

/**
 * **The two halves hold together** — 0096's CHECKs as sentences, run by `CardSchema` on the merged row, so a patch that
 * turns the side, moves or clears the first target, or cuts the total to its first half is refused here before the table
 * refuses it. Every row already satisfies them (the CHECKs), so a read never fails on them.
 */
export function assertPlanParts(row: PlanParts, ctx: z.RefinementCtx): void {
  const say = (path: keyof PlanParts, message: string): void => { ctx.addIssue({ code: 'custom', path: [path], message }) }
  const { direction, target_price_scaled: first, target2_price_scaled: second, part1_lots_hundredths: part1, volume_lots_hundredths: total } = row
  if ((second === null) !== (part1 === null)) say(second === null ? 'target2_price_scaled' : 'part1_lots_hundredths', 'a second target and the first half’s volume go together — both or neither')
  if (second !== null) {
    if (direction === null || first === null) say('target2_price_scaled', 'a second target needs the plan’s side and its first target')
    else if (!isBeyondFirst(direction, first, second)) say('target2_price_scaled', direction === 'LONG' ? "a LONG's second target is above its first" : "a SHORT's second target is below its first")
  }
  if (part1 !== null && (total === null || part1 >= total)) say('part1_lots_hundredths', 'the first half is less than the plan’s total volume')
}
