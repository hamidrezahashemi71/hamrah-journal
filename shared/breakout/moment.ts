import { getCardKind } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'

/**
 * **The moment a card's breakout snapshot describes** (BRK-1, D-869) — read off the registry's `breakout`, never a kind
 * named. Pure. Null for a kind with none.
 *
 * A #trade's is its entry, `occurred_at` (MetaTrader's own instant for a recorded one — the pass reads its exact broker
 * stamp, `mt5_broker_time`, when it has one). A #plan's is its save, `created_at` — except a plan the sync made from a
 * MetaTrader order (`plan_source`), whose save is the order's own instant, its `occurred_at`, not the minute he synced.
 */
export function breakoutMomentOf(card: Pick<Card, 'kind' | 'created_at' | 'occurred_at' | 'plan_source'>): string | null {
  const moment = getCardKind(card.kind).breakout
  if (moment === 'none') return null
  if (moment === 'at-entry') return card.occurred_at
  return card.plan_source === null ? card.created_at : card.occurred_at
}
