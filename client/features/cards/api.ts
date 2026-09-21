import type { Card } from '../../../shared/schemas/card.ts'
import type { CreateCardInput, UpdateCardInput } from '../../../shared/schemas/card-input.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * Every card request the client makes, in one place — the counterpart to `accounts/api.ts`.
 *
 * The calls go through the typed client, so a route rename on the server breaks this file at
 * compile time rather than at runtime (D-007). Note what is *not* here: nothing caches, and
 * nothing invalidates. A caller that has just written knows it has, and re-reads (D-036).
 */

export interface CardChildCounts {
  images: number
}

export async function createCard(input: CreateCardInput): Promise<Card> {
  return unwrap<Card>(await api.api.cards.$post({ json: input }))
}

/**
 * A patch. `sort_index` is not in `UpdateCardInput` and must never be sent: position is the
 * server's to assign, and a card that changes `day` is re-indexed to the end of the new day by
 * the PATCH route (D-027).
 */
export async function updateCard(id: string, input: UpdateCardInput): Promise<Card> {
  return unwrap<Card>(await api.api.cards[':id'].$patch({ param: { id }, json: input }))
}

/** The true counts, read before a delete is offered — never a generic "are you sure?". */
export async function readCardCounts(id: string, signal: AbortSignal): Promise<CardChildCounts> {
  return unwrap<CardChildCounts>(
    await api.api.cards[':id'].counts.$get({ param: { id } }, { init: { signal } }),
  )
}

export async function deleteCard(id: string): Promise<CardChildCounts> {
  return unwrap<CardChildCounts>(await api.api.cards[':id'].$delete({ param: { id } }))
}
