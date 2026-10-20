import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { clearSessionNotes, putBackSessionNote } from '../repository/session-notes.ts'

/**
 * **His session notes, put back by a restore** (0039, FIELD-3, D-637) — inside the restore's one transaction. They are the
 * journal's, not an account's, so the accounts' delete did not take them: a file that holds the key replaces them whole;
 * a file from before 0039 leaves his own standing, as a file from before 0035 leaves his Telegram settings (D-584).
 */
export function putBackSessionNotes(db: Db, journal: Backup): void {
  if (journal.session_notes === undefined) return
  clearSessionNotes(db)
  for (const row of journal.session_notes) putBackSessionNote(db, row)
}
