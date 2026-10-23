import type { Backup } from '../../shared/schemas/backup.ts'
import { isLiveAt } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { listAllExecutorOrders, putBackExecutorOrder } from '../repository/executor-orders.ts'
import { putBackPlanSweep } from '../repository/plan-sweeps.ts'
import { BackupRefused } from './refusal.ts'

/**
 * **The executor's ledger and the sweep's decisions, put back by a restore** (0044, EXEC-1 and PLAN-SWEEP) — inside the
 * restore's one transaction, after the cards they name. Both are an account's, so the accounts' delete took the
 * journal's own a moment ago: the file's rows are what stands, and a file from before 0044 leaves none (D-541's ruling).
 *
 * An order restored as SENT or PLACED is still what the journal last knew; the pass reads its answers again from the
 * EA's files, which a restore does not touch.
 */
export function putBackExecutorRows(db: Db, journal: Backup): void {
  for (const order of journal.executor_orders ?? []) putBackExecutorOrder(db, order)
  for (const sweep of journal.plan_sweeps ?? []) putBackPlanSweep(db, sweep)
}

/**
 * **A restore that would forget a live order is refused** (data-integrity-reviewer, M4) — before anything is touched.
 * An order sent after the backup and still live in MetaTrader would lose its row: no E-6 cancel, no PLAN_CLOSED cancel,
 * S7 letting the plan be sent again, «از پلن» of its fill read MANUAL. «لغو سفارش» first, or wait for it to end.
 */
export function refuseLosingLiveOrders(db: Db, journal: Backup, now: Date): void {
  const held = new Set((journal.executor_orders ?? []).map((order) => order.id))
  const lost = listAllExecutorOrders(db).filter((order) => isLiveAt(order, now.getTime()) && !held.has(order.id))
  if (lost.length === 0) return
  throw new BackupRefused(
    `${String(lost.length)} order${lost.length === 1 ? '' : 's'} sent from a plan ${lost.length === 1 ? 'is' : 'are'} still live in MetaTrader and not in this backup (${lost.map((order) => order.id).join(', ')}). ` +
      'Cancel them on their plans, or wait until they end, then restore. Nothing has been changed.',
  )
}
