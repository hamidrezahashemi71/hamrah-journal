import type { Card } from '../../../../../shared/schemas/card.ts'
import { OWN_CLOSURE_SOURCES, type OwnClosureSource, type PlanClosure } from '../../../../../shared/schemas/plan-closure.ts'

/**
 * **A plan that no longer acts, at a glance** (UX-8 A6, the owner's item of 2026-11-10; D-980): one he marked «از دست رفت»
 * (`missed_at`) or let go — «کنار گذاشتم», his own or the morning sweep's withdrawal — and, since UX-11A1 (D-1029), one
 * whose time ran out («منقضی شد») or that closed by itself («بسته شد»). Its card steps down an ink and says which in a
 * chip. Filled, closed by the broker (canceled, expired, rejected) and open plans keep their look, as he asked. Pure:
 * the facts are the card's and the day's closures.
 */
export type PlanInactivity = 'MISSED' | OwnClosureSource

const isOwn = (source: PlanClosure['source']): source is OwnClosureSource => (OWN_CLOSURE_SOURCES as readonly string[]).includes(source)

export function planInactivityOf(card: Pick<Card, 'id' | 'missed_at'>, closures: readonly Pick<PlanClosure, 'card_id' | 'source'>[]): PlanInactivity | null {
  if (card.missed_at !== null) return 'MISSED'
  const source = closures.find((closure) => closure.card_id === card.id)?.source
  return source !== undefined && isOwn(source) ? source : null
}
