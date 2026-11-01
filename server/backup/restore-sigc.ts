import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackEdgeHealth } from '../repository/edge-health.ts'
import { putBackReconciliation } from '../repository/signal-reconciliations.ts'

/**
 * **SIG-C's weekly runs and reconciliations, put back by a restore** (0056, D-886 … D-889) — inside the restore's one
 * transaction, **after the accounts, the cards and the signals** each row names. The file's own only: the journal's went
 * with its accounts a moment ago, and a file from before 0056 holds neither.
 */
export function putBackSigcRows(db: Db, journal: Backup): void {
  for (const edge of journal.edge_health ?? []) putBackEdgeHealth(db, edge)
  for (const row of journal.signal_reconciliations ?? []) putBackReconciliation(db, row)
}
