import type { Card } from '../../../../../shared/schemas/card.ts'
import type { PlanClosure } from '../../../../../shared/schemas/plan-closure.ts'

/**
 * **A plan that no longer acts, at a glance** (UX-8 A6, the owner's item of 2026-11-10; D-980): one he marked «از دست رفت»
 * (`missed_at`) or let go — «کنار گذاشتم», his own or the morning sweep's withdrawal. Its card steps down an ink and says
 * which in a chip. Filled, closed by the broker (canceled, expired, rejected) and open plans keep their look, as he
 * asked. Pure: the facts are the card's and the day's closures.
 */
export type PlanInactivity = 'MISSED' | 'WITHDRAWN'

export function planInactivityOf(card: Pick<Card, 'id' | 'missed_at'>, closures: readonly Pick<PlanClosure, 'card_id' | 'source'>[]): PlanInactivity | null {
  if (card.missed_at !== null) return 'MISSED'
  return closures.some((closure) => closure.card_id === card.id && closure.source === 'WITHDRAWN') ? 'WITHDRAWN' : null
}
