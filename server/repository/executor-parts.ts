import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { getExecutorOrder } from './executor-orders.ts'

/**
 * **The halves of a two-target send, read from the ledger** (PLAN-PARTS-2, D-1239; 0096's `part_of`) — half 2 names half 1.
 */

/** The other half of an order's send, whichever of the two it is; null for an order that is no half. */
export function otherHalfOf(db: Db, id: string): ExecutorOrder | null {
  const row = db
    .prepare('SELECT id FROM executor_orders WHERE part_of = @id OR id = (SELECT part_of FROM executor_orders WHERE id = @id)')
    .get({ id }) as { id: string } | undefined
  return row === undefined ? null : getExecutorOrder(db, row.id)
}
