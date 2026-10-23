import { z } from 'zod'

import { ExecutorOrderSchema, type ExecutorOrder } from './executor-order.ts'
import { PlanSweepSchema, type PlanSweep } from './plan-sweep.ts'

interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **The executor's ledger and the sweep's decisions, in a backup** (0044, EXEC-1 and PLAN-SWEEP) — spread into
 * `BackupShapeSchema`. Optional, as every list since 0018: a file from before 0044 holds neither, and the journal is
 * replaced as it was (D-541's ruling). Both cascade with their cards' account. The executor's token is not here, nor
 * anywhere in the journal: it lives in `data/secrets/` alone (C2).
 */
export const EXECUTOR_BACKUP_SHAPE = {
  executor_orders: z.array(ExecutorOrderSchema).optional(),
  plan_sweeps: z.array(PlanSweepSchema).optional(),
}

/**
 * Judged before a restore touches anything: an id once (the primary key), a sweep once per plan and day (its key),
 * and each row of an account the file holds and of a card of that same account.
 */
export function executorIssues(
  backup: { readonly executor_orders?: readonly ExecutorOrder[] | undefined; readonly plan_sweeps?: readonly PlanSweep[] | undefined },
  accountIds: ReadonlySet<string>,
  cardAccounts: ReadonlyMap<string, string>,
): Issue[] {
  const issues: Issue[] = []
  const ids = new Set<string>()
  ;(backup.executor_orders ?? []).forEach((order, index) => {
    if (ids.has(order.id)) issues.push({ path: ['executor_orders', index, 'id'], message: `executor_orders contains ${order.id} twice — this backup is damaged` })
    ids.add(order.id)
    if (!accountIds.has(order.account_id)) issues.push({ path: ['executor_orders', index, 'account_id'], message: `the order ${order.id} belongs to account ${order.account_id}, which is not in this backup` })
    if (order.plan_card_id !== null && cardAccounts.get(order.plan_card_id) !== order.account_id) {
      issues.push({ path: ['executor_orders', index, 'plan_card_id'], message: `the order ${order.id} names plan ${order.plan_card_id}, which is not a card of its account in this backup` })
    }
  })
  const decided = new Set<string>()
  ;(backup.plan_sweeps ?? []).forEach((sweep, index) => {
    const key = `${sweep.card_id} ${sweep.broker_day}`
    if (decided.has(key)) issues.push({ path: ['plan_sweeps', index, 'broker_day'], message: `the plan ${sweep.card_id} is decided twice on ${sweep.broker_day} — this backup is damaged` })
    decided.add(key)
    if (!accountIds.has(sweep.account_id)) issues.push({ path: ['plan_sweeps', index, 'account_id'], message: `a sweep of ${sweep.broker_day} belongs to account ${sweep.account_id}, which is not in this backup` })
    if (cardAccounts.get(sweep.card_id) !== sweep.account_id) {
      issues.push({ path: ['plan_sweeps', index, 'card_id'], message: `a sweep of ${sweep.broker_day} names plan ${sweep.card_id}, which is not a card of its account in this backup` })
    }
  })
  return issues
}
