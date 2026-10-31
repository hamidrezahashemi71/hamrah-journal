import type { SessionId } from '../../../shared/sessions/sessions.ts'
import type { SessionNoteRow } from '../../../shared/schemas/session-notes.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/** His session notes (FIELD-3, D-637): journal rows, so backups carry them. Settings writes; the session lines read. */
export async function listSessionNotes(signal: AbortSignal): Promise<SessionNoteRow[]> {
  return unwrap<SessionNoteRow[]>(await api.api['session-notes'].$get(undefined, { init: { signal } }))
}

/** One session's line; `''` removes it. The answer is every note. */
export async function saveSessionNote(session: SessionId, note: string): Promise<SessionNoteRow[]> {
  return announced(unwrap<SessionNoteRow[]>(await api.api['session-notes'][':session'].$put({ param: { session }, json: { note } })))
}
