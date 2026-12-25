import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { insertExecutorOrder } from './executor-orders.ts'

/**
 * A row as it was, by a restore — first without the order it replaced (0078): the file's order is no promise that the
 * order replaced comes first (a clock stepped back between two sends), so every row goes in, then each pair
 * (`putBackReplaced`), inside the restore's one transaction (data-integrity-reviewer's M1). A second half (0096) likewise
 * goes in as an order of no half: the table refuses `part` 2 with no first half beside it (`putBackPart`).
 */
export function putBackExecutorOrder(db: Db, order: ExecutorOrder): void {
  insertExecutorOrder(db, { ...order, replaces: null, ...(order.part === 2 ? { part: null, part_of: null } : {}) })
}

/** The order a row replaced, put back once every row of the file is in — the table's trigger judges the pair then. */
export function putBackReplaced(db: Db, order: Pick<ExecutorOrder, 'id' | 'replaces'>): void {
  if (order.replaces === null) return
  db.prepare('UPDATE executor_orders SET replaces = ? WHERE id = ?').run(order.replaces, order.id)
}

/** A second half and its first (0096), put back in one UPDATE — either column alone is refused by the table. */
export function putBackPart(db: Db, order: Pick<ExecutorOrder, 'id' | 'part' | 'part_of'>): void {
  if (order.part_of === null) return
  db.prepare('UPDATE executor_orders SET part = ?, part_of = ? WHERE id = ?').run(order.part, order.part_of, order.id)
}
