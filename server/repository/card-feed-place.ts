import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { FeedCard } from '../../shared/feed-move/order.ts'
import type { FeedPlace } from '../../shared/schemas/feed-place.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **The SQL of a moved card's place** (FEED-MOVE-1, migration 0091, D-1179) — the one writer of `cards.moved_to_at` and
 * `cards.moved_to_index`. ★'s shape: structure, not a card edit, so no `updated_at` and no revision; `updateCard` calls it too,
 * when his edit gives a moved card another time or day. Whether a move is allowed, and where it lands, is
 * `server/domain/feed-move.ts`'s; the two reads below hand it the day as it is now, inside the route's transaction.
 */

/** Put a card at a place in its day's list, or back at its own time (null) — both columns in one statement, or the table refuses. A card in the bin, or none: false. */
export function setMovedTo(db: Db, cardId: string, place: FeedPlace | null): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his move never lands on a mechanical card (SIM-4)
  return db.prepare(`UPDATE cards SET moved_to_index = ?, moved_to_at = ? WHERE id = ? AND ${visible('live')}`).run(place?.index ?? null, place?.at ?? null, cardId).changes === 1
}

/**
 * **The kinds that hang under a card, at any depth** — in every state and on every day, unfiltered on purpose
 * (`cards-visibility.test.ts`): a trade in the bin comes back under this same card, and one filed on another day may be filed here
 * later. Its own UNION ends a loop a damaged row made.
 */
export function kindsUnder(db: Db, cardId: string): CardKindId[] {
  const rows = db
    .prepare(
      `WITH RECURSIVE under(id, kind) AS (
         SELECT id, kind FROM cards WHERE attached_to_card_id = ?
         UNION
         SELECT below.id, below.kind FROM cards AS below JOIN under ON below.attached_to_card_id = under.id
       ) SELECT kind FROM under`,
    )
    .all(cardId) as { kind: CardKindId }[]
  return rows.map(({ kind }) => kind)
}

/** The day's positions in use, in every state: a card comes back from the bin to where it stood, so a new place keeps off it (`getMaxSortIndex`'s reason, D-218). */
export function feedCardsOfDay(db: Db, accountId: string, day: string): FeedCard[] {
  return db
    .prepare('SELECT id, occurred_at, sort_index, moved_to_at, moved_to_index, attached_to_card_id FROM cards WHERE account_id = ? AND day = ?')
    .all(accountId, day) as FeedCard[]
}
