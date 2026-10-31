import type { Tag, TagCreate, TagPatch } from '../../../shared/schemas/tag.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

/**
 * Every request about his tags and ★ (FIELD-1D, D-593, D-594), through the typed client (D-007). The day read carries
 * a day's tags already (`DayView.tags`, `tag_list`); these are Settings' list and a card's two writes.
 */

export async function listTags(accountId: string, signal: AbortSignal): Promise<Tag[]> {
  return unwrap<Tag[]>(await api.api.accounts[':id'].tags.$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function createTag(accountId: string, input: TagCreate): Promise<Tag> {
  return announced(unwrap<Tag>(await api.api.accounts[':id'].tags.$post({ param: { id: accountId }, json: input })))
}

export async function patchTag(id: string, patch: TagPatch): Promise<Tag> {
  return announced(unwrap<Tag>(await api.api.tags[':id'].$patch({ param: { id }, json: patch })))
}

/** The card's whole set of tags; the answer is the set it now carries, in his order. */
export async function setCardTags(cardId: string, tagIds: readonly string[]): Promise<string[]> {
  return (await announced(unwrap<{ tag_ids: string[] }>(await api.api.cards[':id'].tags.$put({ param: { id: cardId }, json: { tag_ids: [...tagIds] } })))).tag_ids
}

export async function setCardStarred(cardId: string, starred: boolean): Promise<void> {
  await unwrap<{ starred: 0 | 1 }>(await api.api.cards[':id'].starred.$put({ param: { id: cardId }, json: { starred } }))
  announceDayChanged()
}
