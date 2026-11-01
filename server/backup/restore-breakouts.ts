import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackBreakoutSnapshot } from '../repository/breakout-snapshots.ts'

/**
 * **BRK-1's snapshots, put back by a restore** (0054, D-867) — inside the restore's one transaction, **after the cards**
 * each row is about and links. The file's own only, filled or pending as they were: a pending one is filled by the pass
 * from the bars of its own moment, a file from before 0054 holds none and its cards get none (never back-filled).
 */
export function putBackBreakouts(db: Db, journal: Backup): void {
  for (const snapshot of journal.breakout_snapshots ?? []) putBackBreakoutSnapshot(db, snapshot)
}
