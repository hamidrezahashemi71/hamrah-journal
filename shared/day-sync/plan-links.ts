import type { Card } from '../schemas/card.ts'
import type { DayOrder } from '../schemas/day-order.ts'
import type { Deal } from '../schemas/deal.ts'
import type { Ticket } from '../schemas/primitives.ts'
import { planOf } from './propose-helpers.ts'

/**
 * **A `#trade` already in the journal with no plan, whose opening deal came from an order a `#plan` is about**
 * (5L-B-fix; owner's ruling, 2026-10-11). The automatic recording writes the trade at the entry and never a plan, so
 * the trade is there first, and its empty link is filled by the order's ticket, never by price or time:
 *
 * - `row_ticket`: the plan is a row of this sync — filled when he writes (or links) that row, in the same transaction;
 * - `card_id`: a live plan already holds the ticket — written on another day's sync (an order set up before the
 *   broker's midnight and filled after it), or filled from MetaTrader after the entry. Filled by any confirm, and by
 *   the automatic recording's next look: the ticket is the whole of the decision (`data-integrity-reviewer`, 5L-B-fix).
 *
 * Its own file because `proposal.ts` and `propose.ts` are each at the length ceiling.
 */
export interface PlanLinkRow {
  readonly plan: { readonly card_id: string } | { readonly row_ticket: Ticket }
  /** In the fingerprint: an edit to the trade between preview and confirm changes what was shown, so it is a 409. */
  readonly card: { readonly card_id: string; readonly updated_at: string }
}

/**
 * The links for the deals of this read that a live `#trade` already holds (`held`, as the stop rows read them): the
 * plan of the order that produced each deal — a card, or a row of this sync — where the trade names none.
 */
export function planLinksOf(
  held: readonly { readonly deal: Deal; readonly card: Card }[],
  plans: readonly Card[],
  planOrders: ReadonlyMap<string, DayOrder>,
): PlanLinkRow[] {
  return held.flatMap(({ deal, card }): PlanLinkRow[] => {
    const plan = card.from_plan_card_id !== null ? null : planOf(deal, plans, planOrders)
    return plan === null ? [] : [{ plan, card: { card_id: card.id, updated_at: card.updated_at } }]
  })
}
