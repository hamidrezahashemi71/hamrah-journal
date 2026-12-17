import type { PendingFacts } from '../../shared/executor/waiting.ts'
import type { PendingRead } from '../../shared/live-guard/exposure.ts'
import type { PresentQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isLiveAt } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { listOrdersOfPlan, listUnendedOrders } from '../repository/executor-orders.ts'

/**
 * **What the route read at the press, outside the synchronous judging** — the Bid, for a price cancel only (UX-10C), and
 * MetaTrader's pending orders and positions (RISK-FRAME-1 session 2, D-1209: `pendingsFor`, at every preflight and send, and
 * at both halves of a replace). Both are awaited before the judging starts; nothing is awaited between the gates and the
 * insert (`service.ts`).
 */
export interface PressReads {
  readonly bid: PresentQuote | null
  readonly pendings: PendingRead
}

/** No read made: the S7 key's own read (`ownOrdersKeyFor`) reads no gate but S7. At a send, `not-asked` is never ✓ (S4, S5, S10). */
export const NO_READS: PressReads = { bid: null, pendings: { state: 'not-asked' } }

/**
 * **The ledger's half of what is waiting** (D-1209): another plan's order still SENT in its window (`isLiveAt`) — written, not
 * yet answered, so in no snapshot — at its ledger risk, by its plan's symbol and side; and every ticket this plan's own orders
 * ever had, a replace's old one included, so none of them is counted. An order SENT and already placed is in both the ledger
 * and the snapshot until its answer is read: counted twice for those seconds — over, never under.
 */
export function pendingFactsOf(db: Db, plan: Card, account: Account, instant: Date, read: PendingRead): PendingFacts {
  const unanswered = listUnendedOrders(db, account.id)
    .filter((order) => order.status === 'SENT' && order.plan_card_id !== plan.id && isLiveAt(order, instant.getTime()))
    .map((order) => {
      const card = order.plan_card_id === null ? null : getCard(db, order.plan_card_id)
      return { id: order.id, symbol: card?.symbol ?? null, direction: card?.direction ?? null, risk_minor: order.risk_minor }
    })
  const own_tickets = listOrdersOfPlan(db, plan.id).flatMap((order) => (order.order_ticket === null ? [] : [order.order_ticket]))
  return { read, unanswered, own_tickets }
}
