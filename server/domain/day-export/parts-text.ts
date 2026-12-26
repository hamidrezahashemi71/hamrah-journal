import { formatScaled } from '../../../shared/price.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { hasTwoParts, secondHalfOf } from '../../../shared/schemas/plan-parts.ts'

/**
 * **A two-target #plan's halves in the files an AI reads** (PLAN-PARTS-2, D-1243).
 * A one-target plan has none of these words, so its text is what it always was.
 */
type Price = (scaled: number | null) => string
export type OrderPart = 1 | 2
type Halves = Pick<Card, 'target_price_scaled' | 'target2_price_scaled' | 'part1_lots_hundredths' | 'volume_lots_hundredths'>

type Levels = Pick<Card, 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled'>

export const HALF_WORDS: Readonly<Record<OrderPart, string>> = { 1: 'first', 2: 'second' }
const lots = (hundredths: number | null): string => (hundredths === null ? '—' : formatScaled(hundredths, 100))

/** `first half 0.09 lots at target 4160.00, second half 0.08 lots at target 4180.00` — null on a one-target plan. */
export function halvesText(plan: Halves, price: Price): string | null {
  if (!hasTwoParts(plan)) return null
  return `first half ${lots(plan.part1_lots_hundredths)} lots at target ${price(plan.target_price_scaled)}, second half ${lots(secondHalfOf(plan))} lots at target ${price(plan.target2_price_scaled)}`
}

/**
 * The target the plan set for this trade: its half's own. **The order's half is asked first, never the plan's present form**: he may
 * take the second target off, or add one, after the send. `null`: the plan has two, and the trade is not known to be a half of it.
 */
function plannedTarget(plan: Halves, part: OrderPart | null): { readonly label: string; readonly scaled: number | null } | null {
  if (part === null) return hasTwoParts(plan) ? null : { label: 'target', scaled: plan.target_price_scaled }
  return { label: `target of the ${HALF_WORDS[part]} half`, scaled: part === 1 ? plan.target_price_scaled : plan.target2_price_scaled }
}

/**
 * Each price as planned and as executed, with the difference where both exist — same symbol, so the same scale. A half of a
 * two-target plan is set against its own target — «—» once the plan holds none; a trade not known to be a half of a plan that has
 * two has both said, and no difference (D-1243).
 */
export function planAgainst(plan: Halves & Levels, trade: Levels, price: Price, part: OrderPart | null): string {
  const pair = (label: string, planned: number | null, executed: number | null): string =>
    `${label} planned ${price(planned)} / executed ${price(executed)}${planned === null || executed === null ? '' : ` (difference ${price(Math.abs(executed - planned))}${executed === planned ? '' : executed > planned ? ' higher' : ' lower'})`}`
  const own = plannedTarget(plan, part)
  const target = own === null
    ? `target planned ${price(plan.target_price_scaled)} (first half) or ${price(plan.target2_price_scaled)} (second half) / executed ${price(trade.target_price_scaled)} (not known to be a half)`
    : pair(own.label, own.scaled, trade.target_price_scaled)
  return [pair('entry', plan.entry_price_scaled, trade.entry_price_scaled), pair('stop', plan.stop_price_scaled, trade.stop_price_scaled), target].join('; ')
}
