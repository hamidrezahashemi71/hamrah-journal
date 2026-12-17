import type { PendingFacts } from '../../shared/executor/waiting.ts'
import type { PendingRead } from '../../shared/live-guard/exposure.ts'
import type { PresentQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isLiveAt, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { getCard } from '../repository/cards.ts'
import { getExecutorOrder, listAwaitingAnswers, listOrdersOfPlan, listUnendedOrders } from '../repository/executor-orders.ts'

/**
 * **What the route read at the press, outside the synchronous judging** — the Bid, for a price cancel only (UX-10C), and
 * MetaTrader's pending orders and positions (RISK-FRAME-1 session 2, D-1209: `pendingsFor`, at every preflight and send, and
 * at both halves of a replace). Both are awaited before the judging starts; nothing is awaited between the gates and the
 * insert (`service.ts`).
 */
export interface PressReads {
  readonly bid: PresentQuote | null
  readonly pendings: PendingRead
  /** The ledger's rows SENT as the press began, taken before either read is awaited (`sentNow`). */
  readonly sent_before: readonly string[]
}

/** No read made: the S7 key's own read (`ownOrdersKeyFor`) reads no gate but S7. At a send, `not-asked` is never ✓ (S4, S5, S10). */
export const NO_READS: PressReads = { bid: null, pendings: { state: 'not-asked' }, sent_before: [] }

/**
 * Every row SENT now, of any account — what a press holds before it awaits MetaTrader (`readsFor`). Synchronous, so no answer
 * of the EA's can be applied between this and the read's start: one answered while the read is made is still known as sent.
 */
export function sentNow(db: Db): readonly string[] {
  return listAwaitingAnswers(db).filter((order) => order.status === 'SENT').map((order) => order.id)
}

/**
 * **The ledger's half of what is waiting** (D-1209): another plan's order the read may not hold, at its ledger risk, by its
 * plan's symbol and side —
 *
 * - SENT in its window (`isLiveAt`): written, not yet answered, so in no snapshot;
 * - SENT as the press began (`sent_before`) and answered while MetaTrader was read: PLACED but not in its list as read, or
 *   FILLED — the snapshot can be older than the answer, and the position in neither read (data-integrity-reviewer, SEVERE,
 *   on commits 7–9). One PLACED before the press began and missing from the list was filled (its position is in the reads)
 *   or removed: nothing of it is hidden. Two presses within one read's second, the other's order answered inside it, are not
 *   covered — one user, one dialog (D-1209).
 *
 * And every ticket this plan's own orders ever had, a replace's old one included, so none of them is counted. An order in both
 * the ledger's list and the snapshot is counted twice for those seconds — over, never under.
 */
export function pendingFactsOf(db: Db, plan: Card, account: Account, instant: Date, reads: Pick<PressReads, 'pendings' | 'sent_before'>): PendingFacts {
  const read = reads.pendings
  const held = new Set(read.state === 'read' ? read.orders.map((order) => order.ticket) : [])
  const filled = reads.sent_before.flatMap((id) => {
    const order = getExecutorOrder(db, id)
    return order?.status === 'FILLED' && order.account_id === account.id ? [order] : []
  })
  const before = new Set(reads.sent_before)
  const answeredInside = (order: ExecutorOrder): boolean => before.has(order.id)
    && (order.status === 'FILLED' || (order.status === 'PLACED' && (order.order_ticket === null || !held.has(order.order_ticket))))
  const unread = (order: ExecutorOrder): boolean => (order.status === 'SENT' && isLiveAt(order, instant.getTime())) || answeredInside(order)
  const unanswered = [...listUnendedOrders(db, account.id), ...filled]
    .filter((order) => order.plan_card_id !== plan.id && unread(order))
    .map((order) => {
      const card = order.plan_card_id === null ? null : getCard(db, order.plan_card_id)
      return { id: order.id, symbol: card?.symbol ?? null, direction: card?.direction ?? null, risk_minor: order.risk_minor }
    })
  const own_tickets = listOrdersOfPlan(db, plan.id).flatMap((order) => (order.order_ticket === null ? [] : [order.order_ticket]))
  return { read, unanswered, own_tickets }
}
