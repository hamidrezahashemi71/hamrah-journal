import type { ExecutorOrder } from '../schemas/executor-order.ts'
import { secondHalfOf, type PlanParts } from '../schemas/plan-parts.ts'

/**
 * **The two orders of one two-target send, read from the ORDERS** (PLAN-PARTS-2, D-1238) — `part` and `part_of` (0096), never
 * from the plan's present `target2_price_scaled`, which he may edit after the send.
 */
type Parted = Pick<ExecutorOrder, 'id' | 'part_of'>

/** Whether two orders are the halves of one send. */
export const areHalves = (a: Parted, b: Parted): boolean => a.part_of === b.id || b.part_of === a.id

/**
 * A plan's newest send — one order, or both halves with half 1 first — and every order before it (D-1239). `orders` as the ledger
 * lists them, newest first; of a pair half 2 stands first there, since the halves share one moment and half 1 has the smaller id.
 */
export function newestSendOf<T extends Parted>(orders: readonly T[]): { readonly send: readonly T[]; readonly earlier: readonly T[] } {
  const [newest] = orders
  if (newest === undefined) return { send: [], earlier: [] }
  const other = orders.find((one) => areHalves(one, newest))
  if (other === undefined) return { send: [newest], earlier: orders.slice(1) }
  return { send: newest.part_of === other.id ? [other, newest] : [newest, other], earlier: orders.filter((one) => one !== newest && one !== other) }
}

/** The lots an order was sent for, as its plan says them now: the half's own, or the plan's whole. Null when the plan no longer says. */
export const lotsOfOrder = (plan: Pick<PlanParts, 'volume_lots_hundredths' | 'part1_lots_hundredths'>, part: ExecutorOrder['part']): number | null =>
  (part === 1 ? plan.part1_lots_hundredths : part === 2 ? secondHalfOf(plan) : plan.volume_lots_hundredths)

/** What each send among these orders puts at risk: a pair's halves as one sum — they fill together, at one entry. */
export function risksOfSends(orders: readonly (Parted & Pick<ExecutorOrder, 'risk_minor'>)[]): number[] {
  const sums = new Map<string, number>()
  for (const order of orders) sums.set(order.part_of ?? order.id, (sums.get(order.part_of ?? order.id) ?? 0) + order.risk_minor)
  return [...sums.values()]
}
