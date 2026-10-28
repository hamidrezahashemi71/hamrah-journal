import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { addAiThread, putBackAiMessage } from '../repository/ai-threads.ts'

/**
 * **«گفت‌وگو»'s days, put back by a restore** (0048, AI-1A, D-795) — inside the restore's one transaction, **after the
 * cards**, which a saved answer names. The file's own only: the journal's went with its accounts a moment ago, and a
 * file from before 0048 holds none — the journal is replaced as that file was (D-541's rule).
 */
export function putBackAiThreads(db: Db, journal: Backup): void {
  for (const thread of journal.ai_threads ?? []) addAiThread(db, thread)
  for (const message of journal.ai_messages ?? []) putBackAiMessage(db, message)
}
