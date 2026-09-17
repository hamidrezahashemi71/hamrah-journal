import type { Card } from '../../../../shared/schemas/card.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'

/** Taking a deleted card back, and finding the ones a day holds (14e, D-218). Deleting stays in `cards/api.ts`. */

export async function restoreCard(id: string): Promise<Card> {
  return unwrap<Card>(await api.api.cards[':id'].restore.$post({ param: { id } }))
}

export async function readDeletedCards(accountId: string, day: string, signal: AbortSignal): Promise<Card[]> {
  return unwrap<Card[]>(
    await api.api.accounts[':id'].days[':day'].deleted.$get({ param: { id: accountId, day } }, { init: { signal } }),
  )
}
