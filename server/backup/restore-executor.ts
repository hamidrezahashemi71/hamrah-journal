import type { Backup } from '../../shared/schemas/backup.ts'
import { isLiveAt } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { listAllChartLevels, putBackChartLevel } from '../repository/chart-levels.ts'
import { listAllExecutorOrders } from '../repository/executor-orders.ts'
import { putBackExecutorOrder, putBackPart, putBackReplaced } from '../repository/executor-put-back.ts'
import { listAllSettlements, putBackSettlement } from '../repository/executor-settles.ts'
import { listAllChartLines, putBackChartLines } from '../repository/plan-chart.ts'
import { listAllHandHolds, putBackHandHold } from '../repository/plan-hand-holds.ts'
import { listAllPlanSweeps, putBackPlanSweep } from '../repository/plan-sweeps.ts'
import { listUnclearInLife } from '../repository/unlinked-fills.ts'
import { BackupRefused } from './refusal.ts'

/**
 * **The executor's rows, read whole into `journal.json`** — the ledger and the sweep's decisions (0044), and the plans
 * he holds by hand (0078, UX-11A2) — and, a plan's side rows as its hold is, which of each plan's lines the chart draws
 * (0081, UX-11 item 3) — and his chart levels beside them (0089, CHART-1). Here beside their restore, as `sigcRowsOf` is,
 * so `export.ts` stays under its ceiling.
 */
export function executorRowsOf(db: Db): Pick<Backup, 'executor_orders' | 'plan_sweeps' | 'plan_hand_holds' | 'plan_chart_lines' | 'executor_settlements' | 'chart_levels'> {
  return {
    executor_orders: listAllExecutorOrders(db), plan_sweeps: listAllPlanSweeps(db), plan_hand_holds: listAllHandHolds(db), plan_chart_lines: listAllChartLines(db),
    executor_settlements: listAllSettlements(db), // 0086, EXEC-SENT-1
    chart_levels: listAllChartLevels(db), // 0089, CHART-1 — removed ones too: the record of what he drew
  }
}

/**
 * **The executor's ledger and the sweep's decisions, put back by a restore** (0044, EXEC-1 and PLAN-SWEEP) — inside the
 * restore's one transaction, after the cards they name. Both are an account's, so the accounts' delete took the
 * journal's own a moment ago: the file's rows are what stands, and a file from before 0044 leaves none (D-541's ruling).
 * An order that replaced another (0078) is put back without it, and every pair once all the orders are in — the
 * file's order is no promise (data-integrity-reviewer's M1); `executorIssues` judged the pairs against the whole file.
 * The halves of a two-target plan (0096) go back the same way: `partIssues` judged them, the last pass joins them.
 *
 * An order restored as SENT or PLACED is still what the journal last knew; the pass reads its answers again from the
 * EA's files, which a restore does not touch. A plan held by hand (0078) is held again as the file says, and a plan's
 * lines (0081) are drawn as the file says — a file from before 0081 draws every plan's every line. The decisions about
 * doubts (0086) go in once every order is, and as the file holds them — a file from before 0086 leaves every order unsettled.
 * His chart levels (0089) go in after the instruments and the cards they name — never inside `putBackAccounts`, whose
 * cards come after it (data-integrity-reviewer, 2026-12-03); a file from before 0089 leaves none.
 */
export function putBackExecutorRows(db: Db, journal: Backup): void {
  for (const order of journal.executor_orders ?? []) putBackExecutorOrder(db, order)
  for (const order of journal.executor_orders ?? []) putBackReplaced(db, order) // 0078: every pair once every order is in
  for (const order of journal.executor_orders ?? []) putBackPart(db, order) // 0096: every second half to its first, likewise
  for (const row of journal.executor_settlements ?? []) putBackSettlement(db, row) // 0086: after every order (their key)
  for (const sweep of journal.plan_sweeps ?? []) putBackPlanSweep(db, sweep)
  for (const hold of journal.plan_hand_holds ?? []) putBackHandHold(db, hold)
  for (const row of journal.plan_chart_lines ?? []) putBackChartLines(db, row)
  for (const level of journal.chart_levels ?? []) putBackChartLevel(db, level) // 0089: after its instrument and its card
}

/**
 * **A restore that would forget a live order is refused** (data-integrity-reviewer, M4) — before anything is touched.
 * An order sent after the backup and still live in MetaTrader would lose its row: no E-6 cancel, no PLAN_CLOSED cancel,
 * S7 letting the plan be sent again, «از پلن» of its fill read MANUAL. «لغو سفارش» first, or wait for it to end.
 *
 * **A send MetaTrader answered unclearly is such an order too** (EXEC-SENT-1, D-1103; data-integrity-reviewer's minor 2 on
 * 0086 — older than EXEC-SENT-1: the check read SENT and PLACED alone since 0044): unsettled and inside its order's window,
 * its order may be waiting in MetaTrader, and a restore that forgot its row would forget the order with it.
 */
export function refuseLosingLiveOrders(db: Db, journal: Backup, now: Date): void {
  const held = new Set((journal.executor_orders ?? []).map((order) => order.id))
  const unclear = new Set(listUnclearInLife(db, now.toISOString()))
  const lost = listAllExecutorOrders(db).filter((order) => (isLiveAt(order, now.getTime()) || unclear.has(order.id)) && !held.has(order.id))
  if (lost.length === 0) return
  const doubtful = lost.filter((order) => unclear.has(order.id)).map((order) => order.id)
  throw new BackupRefused(
    `${String(lost.length)} order${lost.length === 1 ? '' : 's'} sent from a plan ${lost.length === 1 ? 'is' : 'are'} still live in MetaTrader and not in this backup (${lost.map((order) => order.id).join(', ')}). ` +
      (doubtful.length === 0 ? '' : `MetaTrader answered ${doubtful.join(', ')} unclearly, so it may be there. `) +
      'Cancel them on their plans, or wait until they end, then restore. Nothing has been changed.',
  )
}
