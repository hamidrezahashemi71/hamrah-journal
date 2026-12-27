import { formatScaled } from '../../../../../../shared/price.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'

/**
 * **A folded plan's prices, in the order he reads them** (UX-12 item 10, D-1109) — pure. Entry, stop, target — and the second target of a plan that has one (0096) — each at the
 * symbol's own decimals; a price the plan does not have is left out, never a dash for a number (P1). With no definition of
 * its symbol there is no scale, so there is no price at all: one is never "about".
 */
export type PlanPriceOf = 'entry' | 'stop' | 'target' | 'target2'

export interface PlanPrice {
  readonly of: PlanPriceOf
  readonly value: string
}

export type Prices = Pick<Card, 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled' | 'target2_price_scaled'>

export function planPricesOf(plan: Prices, priceScale: number | null): PlanPrice[] {
  if (priceScale === null) return []
  const prices: readonly (readonly [PlanPriceOf, number | null])[] = [
    ['entry', plan.entry_price_scaled], ['stop', plan.stop_price_scaled], ['target', plan.target_price_scaled], ['target2', plan.target2_price_scaled],
  ]
  return prices.flatMap(([of, scaled]) => (scaled === null ? [] : [{ of, value: formatScaled(scaled, priceScale) }]))
}
