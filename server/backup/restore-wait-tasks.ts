import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { clearWaitTasks, putBackWaitTask } from '../repository/wait-tasks.ts'

/**
 * **His waiting list, put back by a restore** (0047, WAIT-1, D-785) — inside the restore's one transaction, **before the
 * reminders**, which may belong to a task. Mostly the journal's, not an account's, so the accounts' delete did not take
 * it: a file that holds the key replaces it whole — the clear takes each task's reminders with it (CASCADE), and the
 * file's own come back with the rest; a file from before 0047 leaves his list and its reminders standing (D-584, D-637).
 */
export function putBackWaitTasks(db: Db, journal: Backup): void {
  if (journal.wait_tasks === undefined) return
  clearWaitTasks(db)
  for (const task of journal.wait_tasks) putBackWaitTask(db, task)
}
