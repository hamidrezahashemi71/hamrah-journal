import type { Card } from '../../../../shared/schemas/card.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'

/** Taking a deleted card back, and finding the ones a day holds (14e, D-218). Deleting stays in `cards/api.ts`. */

export async function restoreCard(id: string): Promise<Card> {
  return unwrap<Card>(await api.api.cards[':id'].restore.$post({ param: { id } }))
}

/** What destroying a deleted card takes with it — read when its confirmation opens (14g, D-224). */
export interface PermanentLoss {
  images: number
  /** Cards recorded from this one, live and deleted — each loses its link for good. */
  linked: { live: number; deleted: number }
  /** How many kept backups still hold it, of how many kept, and when the oldest of them was taken. */
  backups: { holding: number; kept: number; oldest: string | null }
}

export async function readPermanentLoss(id: string, signal: AbortSignal): Promise<PermanentLoss> {
  return unwrap<PermanentLoss>(
    await api.api.cards[':id']['permanent-counts'].$get({ param: { id } }, { init: { signal } }),
  )
}

export async function deleteCardPermanently(id: string): Promise<{ images: number }> {
  return unwrap<{ images: number }>(await api.api.cards[':id'].permanent.$delete({ param: { id } }))
}

export async function readDeletedCards(accountId: string, day: string, signal: AbortSignal): Promise<Card[]> {
  return unwrap<Card[]>(
    await api.api.accounts[':id'].days[':day'].deleted.$get({ param: { id: accountId, day } }, { init: { signal } }),
  )
}
