import { CANCEL_ANSWER_MS, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The ledger's cancels — all their SQL** (EXEC-1 item 5; EXEC-CANCEL-1, D-1087, D-1088), beside `executor-orders.ts`,
 * which kept the rows' reads and the answers' writer when this half moved out at its ~250-line rule. It imports nothing of
 * the executor's own folder: the reasons and refusal codes are typed from the row's schema and held by 0044's CHECKs.
 *
 * - **Marked after the file is in place** (scope-warden's condition 7) and only onto a row with no cancel yet.
 * - **A refusal written once**, with MetaTrader's code when it explains a SEND_FAILED (0083); never over another refusal.
 * - **At most one open cancel per order**: a second (his press, after a spent one) takes the row only while the spent
 *   one is still there and still spent — a conditional swap.
 * - Instants arrive as arguments — this layer has no clock.
 */
type CancelReason = NonNullable<ExecutorOrder['cancel_reason']>
type CancelRefusal = NonNullable<ExecutorOrder['cancel_refusal']>

/**
 * **The cancel, marked once its file is in place** — onto the rows named, each only if it has no cancel yet. Returns
 * the ids it marked: a row already cancelled is left as it is, which is the once-per-order rule (E-6).
 */
export function markCancelled(db: Db, ids: readonly string[], cancelId: string, reason: CancelReason, at: string): string[] {
  // The cancel's moment is kept with it (0073, UX-9): a plan sent again lists each send and each cancel (his Q3).
  const update = db.prepare('UPDATE executor_orders SET cancel_id = ?, cancel_reason = ?, cancel_at = ?, updated_at = ? WHERE id = ? AND cancel_id IS NULL')
  return db.transaction(() => ids.filter((id) => update.run(cancelId, reason, at, at, id).changes === 1))()
}

/** The code a refusal keeps (0083): MetaTrader's retcode with a SEND_FAILED, inside the column's range — else none. */
export function keptRetcodeOf(code: CancelRefusal, retcode: number | null): number | null {
  return code === 'SEND_FAILED' && retcode !== null && Number.isInteger(retcode) && retcode >= 1 && retcode <= 2_147_483_647 ? retcode : null
}

/**
 * **A cancel the EA refused — kept, so the card says why and the pass does not write it again** — on every row holding
 * that cancel (a CANCEL_ALL holds several), each only once. Returns how many rows it wrote: none means the refusal was
 * already kept, so nothing about it is new (the desktop notice follows only a write, D-1090).
 */
export function markCancelRefused(db: Db, cancelId: string, code: CancelRefusal, retcode: number | null, at: string): number {
  return db
    .prepare('UPDATE executor_orders SET cancel_refusal = @code, cancel_retcode = @retcode, updated_at = @at WHERE cancel_id = @cancelId AND cancel_refusal IS NULL')
    .run({ cancelId, code, retcode: keptRetcodeOf(code, retcode), at }).changes
}

/** The ids of the orders a cancel names that are still PLACED — what a refused cancel leaves in MetaTrader. */
export function listPlacedOfCancel(db: Db, cancelId: string): string[] {
  const rows = db.prepare("SELECT id FROM executor_orders WHERE cancel_id = ? AND status = 'PLACED' ORDER BY unixepoch(created_at, 'subsec'), id").all(cancelId) as { id: string }[]
  return rows.map((row) => row.id)
}

/**
 * A cancel is **spent** (`cancelStateOf`'s twin, in whole milliseconds): refused, written before 0073 with no moment, or
 * unanswered `CANCEL_ANSWER_MS` after its moment. `ROUND`, not a bare cast: `unixepoch`'s seconds are a float, and ×1000
 * may land a hair under the millisecond the text holds. Bound `@atMs`.
 */
const SPENT = `(cancel_refusal IS NOT NULL OR cancel_at IS NULL OR CAST(ROUND(unixepoch(cancel_at, 'subsec') * 1000) AS INTEGER) + ${String(CANCEL_ANSWER_MS)} <= @atMs)`
const HOLDS = `id = @orderId AND status = 'PLACED' AND cancel_id = @spentId AND ${SPENT}`

interface Spent {
  readonly orderId: string
  /** The cancel the row holds now, judged spent. */
  readonly spentId: string
  readonly atMs: number
}

/** Whether the swap would take the row now — asked before the second cancel's file is written (the reviewer's minor 4). */
export function spentCancelHolds(db: Db, spent: Spent): boolean {
  return db.prepare(`SELECT 1 FROM executor_orders WHERE ${HOLDS}`).get(spent) !== undefined
}

/**
 * **His second cancel takes the spent one's place** (D-1087) — only while the row is PLACED and still holds exactly that
 * spent cancel: its id, reason, moment, refusal and code are the new cancel's, the refusal and its code cleared. The
 * ledger no longer names the spent id; its request file in the exec folder keeps it from reuse (`freshId`).
 */
export function replaceSpentCancel(db: Db, swap: Spent & { readonly newId: string; readonly at: string }): boolean {
  return db
    .prepare(`UPDATE executor_orders SET cancel_id = @newId, cancel_reason = 'OWNER', cancel_at = @at, cancel_refusal = NULL, cancel_retcode = NULL, updated_at = @at WHERE ${HOLDS}`)
    .run(swap).changes === 1
}
