import type { SessionId } from '../../shared/sessions/sessions.ts'
import { SessionNoteRowSchema, type SessionNoteRow } from '../../shared/schemas/session-notes.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `session_notes` (migration 0039, FIELD-3, D-637): a row per session he wrote a note for, none for the
 * rest. The journal's, not an account's — an account's delete leaves them; a restore replaces them whole.
 */

/** Every note, by session id — a stable order for a backup; the page lays them out in the registry's. */
export function listSessionNotes(db: Db): SessionNoteRow[] {
  const rows = db.prepare('SELECT session, note, updated_at FROM session_notes ORDER BY session').all()
  return rows.map((row) => SessionNoteRowSchema.parse(row))
}

/** A save: his line in place of the one before, or — for an empty line — no note at all. Answers every note. */
export function saveSessionNote(db: Db, session: SessionId, note: string, at: string): SessionNoteRow[] {
  if (note === '') db.prepare('DELETE FROM session_notes WHERE session = ?').run(session)
  else putBackSessionNote(db, { session, note, updated_at: at })
  return listSessionNotes(db)
}

/** A restore of a file that carries the notes: the ones here go first. */
export function clearSessionNotes(db: Db): void {
  db.prepare('DELETE FROM session_notes').run()
}

/** An upsert, so a restore and a save are the same write. */
export function putBackSessionNote(db: Db, row: SessionNoteRow): void {
  const parsed = SessionNoteRowSchema.parse(row)
  db.prepare(
    `INSERT INTO session_notes (session, note, updated_at) VALUES (@session, @note, @updated_at)
     ON CONFLICT (session) DO UPDATE SET note = excluded.note, updated_at = excluded.updated_at`,
  ).run(parsed)
}
