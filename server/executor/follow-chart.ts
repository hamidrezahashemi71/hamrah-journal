import { isLive, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { listOrdersOfPlan } from '../repository/executor-orders.ts'
import { setShowOnChart } from '../repository/plan-chart.ts'

/**
 * **The chart follows the order** (UX-11 item 2, reading (B) as he ruled it; D-1031; moved out of `pass.ts` unchanged for his
 * word, D-1105): placed, its plan's «نمایش روی چارت» is switched on — a live order shows; expired, cancelled or removed by its
 * price, switched off — unless another order of the plan is live. A refusal, a DRY_RUN answer or a fill changes nothing (a
 * filled plan is no longer open and draws nothing). Through the mark's one writer, as his press — no revision; the plans file
 * follows on its tick. A write the writer refuses is reported and the answer stands.
 */
export function followChart(db: Db, order: ExecutorOrder, status: ExecutorOrder['status'], report: (cause: unknown) => void): void {
  if (order.plan_card_id === null || (status !== 'PLACED' && status !== 'REMOVED' && status !== 'EXPIRED')) return
  const planId = order.plan_card_id
  const anotherLive = listOrdersOfPlan(db, planId).some((one) => one.id !== order.id && isLive(one.status))
  if (status !== 'PLACED' && anotherLive) return
  try {
    setShowOnChart(db, planId, status === 'PLACED')
  } catch (cause: unknown) {
    report(cause)
  }
}
