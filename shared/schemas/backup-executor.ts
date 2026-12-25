import { z } from 'zod'

import { isClosable } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import { CHART_LEVELS_BACKUP_SHAPE, chartLevelIssues } from './backup-chart-levels.ts'
import type { ChartLevelRow } from './chart-level.ts'
import { ExecutorOrderSchema, type ExecutorOrder } from './executor-order.ts'
import { ExecutorSettlementSchema, type ExecutorSettlement } from './executor-settlement.ts'
import { isAllDefault, PlanChartLinesRowSchema, type PlanChartLinesRow } from './plan-chart-lines.ts'
import { PlanHandHoldSchema, type PlanHandHold } from './plan-hand-hold.ts'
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
 *
 * **And the plans he placed by hand, held open** (0078, UX-11A2, D-1037): optional likewise — a file from before 0078
 * holds none, and its plans restore unheld.
 *
 * **And which of a plan's lines the chart draws** (0081, UX-11 item 3, D-1068) — a plan's own side rows, as its hand
 * hold is, so here beside it: optional likewise — a file from before 0081 holds none, and every plan restores drawing
 * all its lines, as it did then. Nothing is back-filled.
 *
 * **And every decision about a doubt** (0086, EXEC-SENT-1, D-1102) — optional likewise: a file from before 0086 holds
 * none, and its orders restore unsettled, as they were then.
 *
 * **And his chart levels** (0089, CHART-1, D-1127) — the other half of what the journal draws on his chart, beside a
 * plan's lines: optional likewise (`backup-chart-levels.ts`); a file from before 0089 holds none. A plan's lines' two new
 * flags read off from an older file (`PlanChartLinesRowSchema`'s defaults).
 */
export const EXECUTOR_BACKUP_SHAPE = {
  executor_orders: z.array(ExecutorOrderSchema).optional(),
  plan_sweeps: z.array(PlanSweepSchema).optional(),
  plan_hand_holds: z.array(PlanHandHoldSchema).optional(),
  plan_chart_lines: z.array(PlanChartLinesRowSchema).optional(),
  executor_settlements: z.array(ExecutorSettlementSchema).optional(),
  ...CHART_LEVELS_BACKUP_SHAPE,
}

interface HeldCard {
  readonly account_id: string
  readonly kind: CardKindId
}

interface HeldInstrument {
  readonly account_id: string
  readonly symbol: string
}

interface Held {
  readonly executor_orders?: readonly ExecutorOrder[] | undefined
  readonly plan_sweeps?: readonly PlanSweep[] | undefined
  readonly plan_hand_holds?: readonly PlanHandHold[] | undefined
  readonly plan_chart_lines?: readonly PlanChartLinesRow[] | undefined
  readonly executor_settlements?: readonly ExecutorSettlement[] | undefined
  readonly chart_levels?: readonly ChartLevelRow[] | undefined
  readonly instruments?: readonly HeldInstrument[] | undefined
}

/**
 * Judged before a restore touches anything: an id once (the primary key), a sweep once per plan and day (its key),
 * and each row of an account the file holds and of a card of that same account. **An order that replaced another**
 * (0078, item 11) names one the file holds, of its own account and plan (`executor_replaces_same_plan`); no order is
 * replaced twice (`uq_executor_orders_replaces`) and no chain of them turns back on itself — judged against the whole
 * file, never its order: the restore puts the pairs back once every row is in (data-integrity-reviewer's M1).
 * **A second half** (0096) names a first half the file holds, of its own account and plan, and no first half has two.
 * **A hand hold** is one per plan, of a plan of its account (0078). **A plan's lines** (0081) are one row per plan, of
 * a plan the file holds (no account of their own — the card's), and never a row at its defaults: the writer keeps none,
 * so one would be a file the journal could not have written. **A decision** (0086) names an order the file holds, once
 * per number (the table's key), and only an order that carries a doubt — the journal writes no other.
 */
export function executorIssues(backup: Held, accountIds: ReadonlySet<string>, cards: ReadonlyMap<string, HeldCard>): Issue[] {
  const issues: Issue[] = []
  const orders = backup.executor_orders ?? []
  const ids = new Map<string, ExecutorOrder>()
  orders.forEach((order, index) => {
    if (ids.has(order.id)) issues.push({ path: ['executor_orders', index, 'id'], message: `executor_orders contains ${order.id} twice — this backup is damaged` })
    ids.set(order.id, order)
    if (!accountIds.has(order.account_id)) issues.push({ path: ['executor_orders', index, 'account_id'], message: `the order ${order.id} belongs to account ${order.account_id}, which is not in this backup` })
    if (order.plan_card_id !== null && cards.get(order.plan_card_id)?.account_id !== order.account_id) {
      issues.push({ path: ['executor_orders', index, 'plan_card_id'], message: `the order ${order.id} names plan ${order.plan_card_id}, which is not a card of its account in this backup` })
    }
  })
  issues.push(...replacementIssues(orders, ids), ...partIssues(orders, ids))
  const numbered = new Set<string>()
  ;(backup.executor_settlements ?? []).forEach((row, index) => {
    const key = `${row.order_id} ${String(row.seq)}`
    if (numbered.has(key)) issues.push({ path: ['executor_settlements', index, 'seq'], message: `the decision ${String(row.seq)} of order ${row.order_id} is listed twice — this backup is damaged` })
    numbered.add(key)
    const order = ids.get(row.order_id)
    if (order === undefined || order.doubt === null) issues.push({ path: ['executor_settlements', index, 'order_id'], message: `a decision names order ${row.order_id}, which is not an order with a doubt in this backup` })
  })
  const decided = new Set<string>()
  ;(backup.plan_sweeps ?? []).forEach((sweep, index) => {
    const key = `${sweep.card_id} ${sweep.broker_day}`
    if (decided.has(key)) issues.push({ path: ['plan_sweeps', index, 'broker_day'], message: `the plan ${sweep.card_id} is decided twice on ${sweep.broker_day} — this backup is damaged` })
    decided.add(key)
    if (!accountIds.has(sweep.account_id)) issues.push({ path: ['plan_sweeps', index, 'account_id'], message: `a sweep of ${sweep.broker_day} belongs to account ${sweep.account_id}, which is not in this backup` })
    if (cards.get(sweep.card_id)?.account_id !== sweep.account_id) {
      issues.push({ path: ['plan_sweeps', index, 'card_id'], message: `a sweep of ${sweep.broker_day} names plan ${sweep.card_id}, which is not a card of its account in this backup` })
    }
  })
  const held = new Set<string>()
  ;(backup.plan_hand_holds ?? []).forEach((hold, index) => {
    if (held.has(hold.card_id)) issues.push({ path: ['plan_hand_holds', index, 'card_id'], message: `the plan ${hold.card_id} is held by hand twice — this backup is damaged` })
    held.add(hold.card_id)
    const card = cards.get(hold.card_id)
    if (card?.account_id !== hold.account_id || !isClosable(card.kind)) {
      issues.push({ path: ['plan_hand_holds', index, 'card_id'], message: `a hand hold names ${hold.card_id}, which is not a plan of its account in this backup` })
    }
  })
  const lined = new Set<string>()
  ;(backup.plan_chart_lines ?? []).forEach((row, index) => {
    if (lined.has(row.card_id)) issues.push({ path: ['plan_chart_lines', index, 'card_id'], message: `the plan ${row.card_id}'s chart lines are listed twice — this backup is damaged` })
    lined.add(row.card_id)
    const card = cards.get(row.card_id)
    if (card === undefined || !isClosable(card.kind)) {
      issues.push({ path: ['plan_chart_lines', index, 'card_id'], message: `chart lines name ${row.card_id}, which is not a plan in this backup` })
    }
    if (isAllDefault(row)) issues.push({ path: ['plan_chart_lines', index], message: `the plan ${row.card_id}'s chart lines are all at their defaults — the journal never keeps such a row; this backup is damaged` })
  })
  issues.push(...chartLevelIssues(backup.chart_levels ?? [], accountIds, backup.instruments ?? [], cards)) // 0089
  return issues
}

/** Each pair (0078): the order replaced is in the file, of the same account and plan, replaced once, and no chain loops. */
function replacementIssues(orders: readonly ExecutorOrder[], ids: ReadonlyMap<string, ExecutorOrder>): Issue[] {
  const issues: Issue[] = []
  const replaced = new Set<string>()
  orders.forEach((order, index) => {
    if (order.replaces === null) return
    const path = ['executor_orders', index, 'replaces']
    const target = ids.get(order.replaces)
    if (target?.account_id !== order.account_id || target.plan_card_id !== order.plan_card_id) {
      issues.push({ path, message: `the order ${order.id} replaces ${order.replaces}, which is not an order of its own plan in this backup` })
    }
    if (replaced.has(order.replaces)) issues.push({ path, message: `the order ${order.replaces} is replaced twice — this backup is damaged` })
    replaced.add(order.replaces)
    // Back along the chain: one that comes round to this order again is a loop no send could have made.
    const seen = new Set([order.id])
    for (let at = ids.get(order.replaces); at !== undefined; at = at.replaces === null ? undefined : ids.get(at.replaces)) {
      if (seen.has(at.id)) {
        issues.push({ path, message: `the order ${order.id} replaces an order that, in turn, replaces it — this backup is damaged` })
        break
      }
      seen.add(at.id)
    }
  })
  return issues
}

/**
 * Each second half (0096): its first half is in the file, is a first half, and is of the same account and plan; none is
 * named twice. A first half with no second is not damage — half 2's request may have failed to be written — and the
 * table takes it.
 */
function partIssues(orders: readonly ExecutorOrder[], ids: ReadonlyMap<string, ExecutorOrder>): Issue[] {
  const issues: Issue[] = []
  const paired = new Set<string>()
  orders.forEach((order, index) => {
    if (order.part_of === null) return
    const path = ['executor_orders', index, 'part_of']
    const first = ids.get(order.part_of)
    if (first?.part !== 1 || first.account_id !== order.account_id || first.plan_card_id !== order.plan_card_id) {
      issues.push({ path, message: `the order ${order.id} is the second half of ${order.part_of}, which is not a first half of its own plan in this backup` })
    }
    if (paired.has(order.part_of)) issues.push({ path, message: `the order ${order.part_of} has two second halves — this backup is damaged` })
    paired.add(order.part_of)
  })
  return issues
}
