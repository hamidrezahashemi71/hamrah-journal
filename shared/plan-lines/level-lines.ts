import { formatScaled } from '../price.ts'
import type { Card } from '../schemas/card.ts'
import { isLive, isLiveAt, type ExecutorOrder } from '../schemas/executor-order.ts'
import { planLabelOf, type PlanLineRow } from './file.ts'

/**
 * **A plan's two level lines — its order's price condition («C») and its invalidation («I»)** (PLAN-CANCEL-1B items 1–4,
 * absorbed by CHART-1; D-1128; the plan's §2.2, data-integrity-reviewer's MAJOR 6: "may be in MetaTrader" defined here,
 * never by a reader of its own). Pure. Never gated on the plan's three price lines or on its own switch (D-1068): a plan
 * switched off the chart, or filled — which `listOpenPlans` drops — still draws them while they hold.
 *
 * - **The order that may be in MetaTrader**: the plan's orders with a live status (`LIVE_STATUSES`: SENT, PLACED), a SENT
 *   one only inside its window (`isLiveAt` — a SENT row whose process died stays SENT for ever and must not draw for
 *   ever); live first, then the latest by `created_at`, then id — during a replace the old PLACED and the new SENT stand
 *   together, and a refused replacement falls back to the old order. UNSENT, WOULD_PLACE, REFUSED (a doubt too — EXEC-SENT-1:
 *   it draws once it is settled into what MetaTrader shows), REMOVED, EXPIRED and FILLED draw no C.
 * - **C** at that order's `cancel_price`, copied as the ledger holds it (0074's CHECK keeps it the file's price shape),
 *   never through a number, while `show_cancel` — it leaves when the order fills or ends.
 * - **I** at the plan's invalidation, while `show_invalidation`, and either such an order or a live trade recorded from the
 *   plan that is still open (`isOpenTrade`). The caller gives only a live plan of a non-mechanical account; a binned
 *   trade is no trade here. It leaves at the trade's close, or at an unfilled end.
 */

/** A plan with a level line switched on — what the plans file is written from. */
export type LevelLinePlan = Pick<Card, 'id' | 'occurred_at' | 'direction' | 'invalidation_level_scaled'> & {
  readonly show_cancel: 0 | 1
  readonly show_invalidation: 0 | 1
}

type OrderFacts = Pick<ExecutorOrder, 'id' | 'status' | 'created_at' | 'expires_at' | 'cancel_price'>

const later = (a: OrderFacts, b: OrderFacts): boolean => {
  const by = Date.parse(a.created_at) - Date.parse(b.created_at)
  return by > 0 || (by === 0 && a.id > b.id)
}

/** **The plan's order that may be in MetaTrader now**, or null — live first, then the latest. */
export function orderInMetaTraderOf<Order extends OrderFacts>(orders: readonly Order[], nowMs: number): Order | null {
  let latest: Order | null = null
  for (const order of orders) {
    if (!isLive(order.status) || (order.status === 'SENT' && !isLiveAt(order, nowMs))) continue
    if (latest === null || later(order, latest)) latest = order
  }
  return latest
}

/** The plan's C and I rows at its instrument's scale — none, one or both. */
export function levelLineRowsOf(plan: LevelLinePlan, order: OrderFacts | null, tradeOpen: boolean, priceScale: number): PlanLineRow[] {
  const label = planLabelOf(plan)
  const side = plan.direction ?? ''
  const rows: PlanLineRow[] = []
  if (plan.show_cancel === 1 && order !== null && order.cancel_price !== null) rows.push({ plan_id: plan.id, label, side, kind: 'C', price: order.cancel_price, source: 'field' })
  if (plan.show_invalidation === 1 && plan.invalidation_level_scaled !== null && (order !== null || tradeOpen)) {
    rows.push({ plan_id: plan.id, label, side, kind: 'I', price: formatScaled(plan.invalidation_level_scaled, priceScale), source: 'field' })
  }
  return rows
}
