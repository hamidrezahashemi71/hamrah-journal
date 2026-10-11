import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import { planForDeal } from '../deal-offers.ts'
import type { TradeFill } from '../trade-fill.ts'
import type { SyncRow } from './proposal.ts'

/** Two helpers of `propose.ts`, moved out on 23C-2 when the stops would have taken it past the ~250-line rule. */

/**
 * Oldest first, by the broker's own stamp — the order he did things in, and the order they are written. Ties
 * break on the ticket, so the proposal (and its fingerprint) never depends on the order the connector listed
 * two rows of one second in (`data-integrity-reviewer`, 23A-2).
 */
export function byStamp<T extends { readonly ticket: string }>(rows: readonly T[], stamp: (row: T) => number): T[] {
  return [...rows].sort((a, b) => stamp(a) - stamp(b) || a.ticket.localeCompare(b.ticket))
}

/**
 * **The plan a deal is recorded from, by ticket only** — a live card first (`planForDeal`, the one-card
 * fill's own rule), else a plan row of this sync whose order produced the deal. Never by price or time.
 */
export function planOf(
  fill: Pick<TradeFill, 'position_id' | 'order'>,
  plans: readonly Card[],
  planOrders: ReadonlyMap<string, DayOrder>,
): SyncRow['plan'] {
  const card = planForDeal(fill, plans)
  if (card !== null) return { card_id: card.id }
  for (const [ticket, order] of planOrders) {
    if (ticket === `ORDER:${String(fill.order)}` || order.position_id === fill.position_id) return { row_ticket: ticket }
  }
  return null
}
