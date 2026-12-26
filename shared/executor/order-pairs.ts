import type { ExecutorOrder } from '../schemas/executor-order.ts'

/**
 * **The two orders of one two-target send, read from the ORDERS** (PLAN-PARTS-2, D-1238) — `part` and `part_of` (0096), never
 * from the plan's present `target2_price_scaled`, which he may edit after the send.
 */
type Parted = Pick<ExecutorOrder, 'id' | 'part_of'>

/** Whether two orders are the halves of one send. */
export const areHalves = (a: Parted, b: Parted): boolean => a.part_of === b.id || b.part_of === a.id

/** What each send among these orders puts at risk: a pair's halves as one sum — they fill together, at one entry. */
export function risksOfSends(orders: readonly (Parted & Pick<ExecutorOrder, 'risk_minor'>)[]): number[] {
  const sums = new Map<string, number>()
  for (const order of orders) sums.set(order.part_of ?? order.id, (sums.get(order.part_of ?? order.id) ?? 0) + order.risk_minor)
  return [...sums.values()]
}
