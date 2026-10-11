import { mistakeProposals } from '../../shared/mistakes/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { listAlertsNaming } from '../repository/alert-events.ts'
import { listImagesByCards } from '../repository/card-images.ts'
import { listClosuresByCards } from '../repository/plan-closures.ts'
import { listSettlingCards } from '../repository/settling-cards.ts'

/**
 * **What rides along with a day's cards** — one query each for the whole day, never one per card (an N+1 that grows
 * with the day, and the app has no cache to absorb it, D-036).
 *
 * - `images`: every card's images, keyed by card id.
 * - `closures`: the plans closed by MetaTrader's order state or withdrawn by him (23B-5).
 * - `settlements`: for each card of the day that other cards settle, those cards — **from any day** — keyed by the
 *   settled card's id (UX-2, D-382). A card nothing settles has no key.
 * - `mistake_proposals`: the mistake tags a live-guard alert offers on the day's trades (session 6) — derived here from
 *   the alerts that name each card's position, **on any day**, and stored nowhere. He applies one by a click, or not.
 *
 * Lifted out of `app.ts` with UX-2, which would have grown it past its ceiling (`shared/file-length.test.ts`).
 */
export function dayAttachments(db: Db, accountId: string, dayCards: readonly Card[]) {
  const ids = dayCards.map((card) => card.id)
  const settlements: Record<string, Card[]> = {}
  for (const card of listSettlingCards(db, accountId, ids)) {
    if (card.settles_card_id !== null) (settlements[card.settles_card_id] ??= []).push(card)
  }
  const positions = dayCards.flatMap((card) => (card.mt5_position_ticket === null ? [] : [card.mt5_position_ticket]))
  const mistake_proposals = mistakeProposals(dayCards, listAlertsNaming(db, accountId, positions))
  return { images: listImagesByCards(db, ids), closures: listClosuresByCards(db, ids), settlements, mistake_proposals }
}
