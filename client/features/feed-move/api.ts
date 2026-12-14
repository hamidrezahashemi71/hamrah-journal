import { placeOf } from '../../../shared/feed-move/order.ts'
import { MOVE_REFUSALS, type MoveRefusal } from '../../../shared/feed-move/rules.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { FeedPlace } from '../../../shared/schemas/feed-place.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import type { Neighbours } from './gap.ts'

/** The server's reason, for the toast to say in his words. */
export class MoveRefused extends Error {
  override name = 'MoveRefused'
  readonly refusal: MoveRefusal
  constructor(refusal: MoveRefusal) {
    super(refusal)
    this.refusal = refusal
  }
}

/** What a move answers: the card as it left it, and the place it held before. */
interface MoveAnswer {
  readonly card: Card
  readonly was: FeedPlace | null
}

/** The undo's body (D-1181): where it stood before, and the card as THIS move left it. */
export interface PutBack {
  readonly to: 'place'
  readonly place: FeedPlace | null
  readonly instead_of: FeedPlace | null
  readonly day: string
  readonly occurred_at: string
}

/** Read off the move's own answer, never off a later read: a change made since is what the server refuses the undo by. */
export const putBackOf = ({ card, was }: MoveAnswer): PutBack => ({ to: 'place', place: was, instead_of: placeOf(card), day: card.day, occurred_at: card.occurred_at })

/** The refusal in a 409, or null — read off a clone, so the caller can still read the body. */
export async function moveRefusalIn(response: Response): Promise<MoveRefusal | null> {
  if (response.status !== 409) return null
  const body: unknown = await response.clone().json().catch(() => null)
  const refusal = typeof body === 'object' && body !== null && 'refusal' in body ? body.refusal : null
  return MOVE_REFUSALS.find((one) => one === refusal) ?? null
}

/**
 * **His move, and its undo** (FEED-MOVE-1, D-1184) — `PUT /api/cards/:id/moved-to`, announced so the day re-reads (§4 «Refetch
 * after a write»). A refusal is announced too, before it is thrown: it says this page is behind the day, and then it is not.
 */
async function moved(cardId: string, json: PutBack | ({ readonly to: 'gap' } & Neighbours)): Promise<MoveAnswer> {
  const response: Response = await api.api.cards[':id']['moved-to'].$put({ param: { id: cardId }, json })
  const refusal = await moveRefusalIn(response)
  if (refusal !== null) {
    announceDayChanged()
    throw new MoveRefused(refusal)
  }
  return announced(unwrap<MoveAnswer>(response))
}

/** Into the gap between two cards; the answer is what its undo sends. */
export async function moveCard(cardId: string, { older_id, newer_id }: Neighbours): Promise<PutBack> {
  return putBackOf(await moved(cardId, { to: 'gap', older_id, newer_id }))
}

/** The fifteen seconds' undo: back where it was. */
export async function putBack(cardId: string, back: PutBack): Promise<void> {
  await moved(cardId, back)
}
