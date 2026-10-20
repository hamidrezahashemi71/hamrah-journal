import { useMemo } from 'react'

import type { SessionId } from '../../../shared/sessions/sessions.ts'
import { useResource } from '../../app/useResource.ts'
import { listSessionNotes } from './api.ts'

/** His notes by session, read once when a view of the sessions is drawn (FIELD-3, D-637). None yet, or unread: none. */
export function useSessionNotes(): ReadonlyMap<SessionId, string> {
  const notes = useResource((signal) => listSessionNotes(signal), [])
  return useMemo(() => new Map((notes.data ?? []).map((row) => [row.session, row.note])), [notes.data])
}
