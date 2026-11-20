import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { listAllDayWatches, putBackDayWatch } from '../repository/day-watch.ts'
import { listAllEdgeHealth, putBackEdgeHealth } from '../repository/edge-health.ts'
import { listAllReconciliations, putBackReconciliation } from '../repository/signal-reconciliations.ts'
import { listAllSignalPlans, putBackSignalPlan } from '../repository/signal-plans.ts'
import { listAllShadowOutcomes, putBackShadowOutcome } from '../repository/signal-shadow-outcomes.ts'

/**
 * **SIG-C's weekly runs and reconciliations, put back by a restore** (0056, D-886 … D-889) — inside the restore's one
 * transaction, **after the accounts, the cards and the signals** each row names. The file's own only: the journal's went
 * with its accounts a moment ago, and a file from before 0056 holds neither (one from before 0063, no shadow outcome).
 */
export function putBackSigcRows(db: Db, journal: Backup): void {
  for (const edge of journal.edge_health ?? []) putBackEdgeHealth(db, edge)
  for (const row of journal.signal_reconciliations ?? []) putBackReconciliation(db, row)
  for (const row of journal.signal_shadow_outcomes ?? []) putBackShadowOutcome(db, row) // 0063, SIG-C-SHADOW
  for (const row of journal.day_watch ?? []) putBackDayWatch(db, row) // 0064, WATCH-1 — after the accounts it names
  for (const row of journal.signal_plans ?? []) putBackSignalPlan(db, row) // 0080, UX-11 item 29 — after its signal and its plan
}

/** **SIG-C's lists, as a backup takes them** — the runs and reconciliations (0056), the shadow outcomes (0063), the days watched (0064), the plans made from signals (0080). */
export function sigcRowsOf(db: Db): Pick<Backup, 'edge_health' | 'signal_reconciliations' | 'signal_shadow_outcomes' | 'day_watch' | 'signal_plans'> {
  return {
    edge_health: listAllEdgeHealth(db), signal_reconciliations: listAllReconciliations(db), signal_shadow_outcomes: listAllShadowOutcomes(db),
    day_watch: listAllDayWatches(db), signal_plans: listAllSignalPlans(db),
  }
}
