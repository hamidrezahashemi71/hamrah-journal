import { z } from 'zod'

import { SESSION_IDS } from '../sessions/sessions.ts'
import { NOT_ONE_LINE } from './day-mood.ts'
import { IsoInstantSchema } from './primitives.ts'

/**
 * **His note on each trading session** (FIELD-3, migration 0039, D-637): one line per session, shown in the session
 * line's tooltip. A session with no note has no row. Each rule is one the table holds too, under the name given — the
 * schema's "one line" the stricter of the two (every Unicode space and line break, the table's CHECK four characters),
 * which is safe because every write, a restore's included, passes this schema first (D-087, D-641).
 */

/** `session_note_session_is_known` — the registry's ids, so a sixth session is one line there and one in a migration. */
export const SessionIdSchema = z.enum(SESSION_IDS)

export const SESSION_NOTE_MAX = 200

/** `session_note_is_one_short_line`: 1–200 characters, no space at either end, no line break of any kind (as D-619). */
export const SessionNoteSchema = z
  .string()
  .refine((text) => { const length = Array.from(text).length; return length >= 1 && length <= SESSION_NOTE_MAX }, `expected 1 to ${String(SESSION_NOTE_MAX)} characters`)
  .refine((text) => text === text.trim() && !NOT_ONE_LINE.test(text), 'expected one line with no space at either end')

/** One note, as the table holds it and a backup carries it. */
export const SessionNoteRowSchema = z.strictObject({
  session: SessionIdSchema,
  note: SessionNoteSchema,
  updated_at: IsoInstantSchema,
})

/** What Settings sends for one session: his line, trimmed by the page — `''` removes the note. */
export const SessionNoteInputSchema = z.strictObject({ note: z.union([z.literal(''), SessionNoteSchema]) })

export type SessionNoteRow = z.infer<typeof SessionNoteRowSchema>
export type SessionNoteInput = z.infer<typeof SessionNoteInputSchema>
