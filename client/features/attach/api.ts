import type { AttachFacts, AttachRefusal } from '../../../shared/attach/rules.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { attachRefusalIn } from './refusals.ts'

/**
 * **His drop and his detach** (LIVE-1 AMENDMENT A) — `PUT` / `DELETE /api/cards/:id/attachment`, each announced so the
 * day re-reads (§4 «Refetch after a write»). A refusal comes back as its reason (`AttachRefused`), for the toast to say
 * in his words; the client asks the same rule first (`attachRefusal`), so this is the race, not the common case.
 */
export class AttachRefused extends Error {
  readonly refusal: AttachRefusal
  constructor(refusal: AttachRefusal) {
    super(refusal)
    this.refusal = refusal
  }
}

async function refusedOr<T>(response: Response): Promise<T> {
  const refusal = await attachRefusalIn(response)
  if (refusal !== null) throw new AttachRefused(refusal)
  return unwrap<T>(response)
}

/** `undo` is the detach strip's alone: what the detach took out goes back, whatever became of the parent's time or place since (D-1180). */
export async function attachCard(cardId: string, parentId: string, asked: AttachFacts['asked'] = 'whole'): Promise<void> {
  await announced(refusedOr<{ child: Card | null }>(await api.api.cards[':id'].attachment.$put({ param: { id: cardId }, json: { parent_id: parentId, ...(asked === 'undo' ? { undo: true as const } : {}) } })))
}

/** The card it was drawn under, for the fifteen seconds' undo. */
export async function detachCard(cardId: string): Promise<string> {
  return (await announced(refusedOr<{ parent_id: string }>(await api.api.cards[':id'].attachment.$delete({ param: { id: cardId } })))).parent_id
}
