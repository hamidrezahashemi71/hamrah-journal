import type { CardRevision } from '../../../shared/schemas/card-revision.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/** A card's history, newest first — read when its «تاریخچهٔ ویرایش» is opened (FIELD-1E, D-606). */
export async function readRevisions(cardId: string, signal: AbortSignal): Promise<CardRevision[]> {
  return unwrap<CardRevision[]>(await api.api.cards[':id'].revisions.$get({ param: { id: cardId } }, { init: { signal } }))
}
