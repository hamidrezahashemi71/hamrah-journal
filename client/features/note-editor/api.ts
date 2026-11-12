import type { Card } from '../../../shared/schemas/card.ts'
import { announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import type { AutosaveOutcome } from './autosave.ts'
import type { NoteText } from './doc.ts'

/**
 * **The editor's autosave** (NOTE-1A, D-966) — `PUT /api/cards/:id/autosave`: the text, with no history row, over the text
 * it last wrote (`expected`). Not announced: the day is not re-read every half a minute behind the editor — the seal, a
 * patch, is announced when he saves or closes. 409: the card holds another text now; anything else not 200 is a failure
 * the next tick tries again.
 */
export async function autosaveNote(cardId: string, text: NoteText, expected: NoteText): Promise<AutosaveOutcome> {
  const response = await api.api.cards[':id'].autosave.$put({ param: { id: cardId }, json: { ...text, expected } })
  if (response.status === 409) return { outcome: 'changed' }
  if (!response.ok) return { outcome: 'failed' }
  const card: Pick<Card, 'updated_at'> = await response.json()
  return { outcome: 'saved', updatedAt: card.updated_at }
}

export type SealOutcome = { readonly outcome: 'sealed'; readonly updatedAt: string } | { readonly outcome: 'changed' } | { readonly outcome: 'gone' }

/**
 * **The close's seal** (D-966): the text autosave wrote, patched as itself and over itself (`expected`), so its one
 * history row is recorded — and nothing is written when the card holds another text now (`data-integrity-reviewer`'s
 * S1, 409) or is gone (m4, 404): the dialog then closes with nothing to seal. Announced, so the day re-reads. Any other
 * refusal throws with the server's sentence, and the dialog stays.
 */
export async function sealNote(cardId: string, text: NoteText): Promise<SealOutcome> {
  const response = await api.api.cards[':id'].$patch({ param: { id: cardId }, json: { ...text, expected: text } })
  if (response.status === 409) return { outcome: 'changed' }
  if (response.status === 404) return { outcome: 'gone' }
  const card = await announced(unwrap<Card>(response))
  return { outcome: 'sealed', updatedAt: card.updated_at }
}
