import { z } from 'zod'

import { SessionNoteRowSchema, type SessionNoteRow } from './session-notes.ts'

/** One problem, as `ctx.addIssue` takes it — `backup-guard.ts`'s shape. */
interface Issue {
  readonly path: (string | number)[]
  readonly message: string
}

/**
 * **His session notes, in a backup** (0039, FIELD-3, D-637) — spread into `BackupShapeSchema`. Optional, as every list
 * since 0015. The journal's, not an account's: a file that holds the key replaces his notes; a file from before 0039
 * leaves them standing, as a file from before 0035 leaves his Telegram settings (D-584).
 */
export const SESSION_NOTE_BACKUP_SHAPE = {
  session_notes: z.array(SessionNoteRowSchema).optional(),
}

/** **0039's list, judged before a restore touches anything**: each session once — the table's primary key. */
export function sessionNoteIssues(notes: readonly SessionNoteRow[]): Issue[] {
  const seen = new Set<string>()
  return notes.flatMap((note, index) => {
    const twice = seen.has(note.session)
    seen.add(note.session)
    return twice ? [{ path: ['session_notes', index, 'session'], message: `the note on session ${note.session} is in this backup twice — this backup is damaged` }] : []
  })
}
