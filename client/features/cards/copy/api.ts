import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { api } from '../../../app/rpc.ts'
import { unwrap } from '../../../app/useResource.ts'
import { announceDayChanged } from '../../../app/dayChanged.ts'

/**
 * Paste a copied card as a new one on `day` of `accountId` (UX-4). The client names only where it goes: the text,
 * the fields and the images are the server's to read from the source, as it is now.
 *
 * `gone` is the 404 — the source was deleted or destroyed, or a restore replaced the journal, since it was copied.
 */
export async function pasteCard(sourceId: string, accountId: string, day: string): Promise<{ card: Card; images: CardImage[] } | { gone: true }> {
  const response = await api.api.cards[':id'].copy.$post({ param: { id: sourceId }, json: { account_id: accountId, day } })
  if (response.status === 404) return { gone: true }
  announceDayChanged()
  return unwrap<{ card: Card; images: CardImage[] }>(response)
}
