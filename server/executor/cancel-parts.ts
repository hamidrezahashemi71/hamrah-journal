import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { otherHalfOf } from '../repository/executor-parts.ts'
import { cancelByOwner, type CancelDeps } from './cancel.ts'

/**
 * **«لغو سفارش» on a two-target send cancels every live half** (PLAN-PARTS-2, D-1239; the plan's §P4) — one press, whichever half
 * it names: the pair is read from `part_of`, and each half goes through his own cancel's rules (`cancelByOwner`), a CANCEL each.
 * A half that is not placed, or whose cancel is still open, takes none; when neither takes one, the press is refused as before.
 *
 * **A half the EA had not answered yet** cannot be cancelled then — its cancel could overtake its PLACE (M2). The press was for
 * both, so the pass writes that half's cancel once it is placed (`owedACancel`), as his: nobody else's cancel ever does that.
 */
export function cancelSend(deps: CancelDeps, order: ExecutorOrder): ReturnType<typeof cancelByOwner> {
  const other = order.part === null ? null : otherHalfOf(deps.db, order.id)
  if (other === null) return cancelByOwner(deps, order)
  const cancelled: string[] = []
  for (const half of order.part === 1 ? [order, other] : [other, order]) {
    const written = cancelByOwner(deps, half)
    if (Array.isArray(written)) cancelled.push(...written)
  }
  return cancelled.length === 0 ? { refused: 'not-live' } : cancelled
}

/** Whether his «لغو سفارش» was pressed on this order's other half, and this one was left standing by it. */
export const owedACancel = (db: Db, order: ExecutorOrder): boolean =>
  order.part !== null && order.cancel_id === null && otherHalfOf(db, order.id)?.cancel_reason === 'OWNER'
