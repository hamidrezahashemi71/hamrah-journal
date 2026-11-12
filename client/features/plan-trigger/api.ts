import type { Card } from '../../../shared/schemas/card.ts'
import { announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * «تریگر زد» and its undo (UX-8 A2, D-978) — journal writes (`server/http/plans.ts`), announced so the day re-reads and
 * «ارسال» appears with no reload (DS S4). A refusal comes back as the server's sentence, thrown.
 */
export async function markTriggered(cardId: string): Promise<Card> {
  return announced(unwrap<Card>(await api.api.cards[':id'].trigger.$post({ param: { id: cardId } })))
}

export async function unmarkTriggered(cardId: string): Promise<Card> {
  return announced(unwrap<Card>(await api.api.cards[':id'].trigger.$delete({ param: { id: cardId } })))
}
