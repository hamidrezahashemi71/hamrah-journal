import type { Card } from '../../../shared/schemas/card.ts'
import { DUPLICATE_REFUSALS, type DuplicateOffer, type DuplicateRefusal } from '../../../shared/schemas/plan-duplicate.ts'
import { announced } from '../../app/dayChanged.ts'
import { ClientRefusal } from '../../app/errors.ts'
import type { Language } from '../../app/language.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { PLAN_DUPLICATE_WORDS } from './locale/index.ts'

/** The server's own judge (PLAN-DUP-1): asked as the menu opens, and again by the press in the step that writes. */
export async function readDuplicateOffer(cardId: string, signal: AbortSignal): Promise<DuplicateOffer> {
  return unwrap<DuplicateOffer>(await api.api.cards[':id'].duplicate.$get({ param: { id: cardId } }, { init: { signal } }))
}

/** The press: the new plan as it stands. A refusal is said in his words; anything else the journal refuses, in its own. */
export async function duplicatePlan(cardId: string, language: Language): Promise<Card> {
  const response: Response = await api.api.cards[':id'].duplicate.$post({ param: { id: cardId }, json: { language } })
  const why = await refusalIn(response)
  if (why !== null) throw ClientRefusal.of(PLAN_DUPLICATE_WORDS, (words) => words.why[why])
  return announced(unwrap<Card>(response))
}

/** Its undo: the card's ordinary delete — into the bin, whole; an order he sent meanwhile is cancelled as any binned plan's. */
export async function takeBackDuplicate(cardId: string): Promise<void> {
  await announced(unwrap<unknown>(await api.api.cards[':id'].$delete({ param: { id: cardId } })))
}

async function refusalIn(response: Response): Promise<DuplicateRefusal | null> {
  if (response.status !== 409) return null
  const body: unknown = await response.clone().json().catch(() => null)
  const why = typeof body === 'object' && body !== null && 'why' in body ? body.why : null
  return DUPLICATE_REFUSALS.find((one) => one === why) ?? null
}
