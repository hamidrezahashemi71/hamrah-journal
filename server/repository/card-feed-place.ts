import type { FeedPlace } from '../../shared/schemas/feed-place.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **The SQL of a moved card's place** (FEED-MOVE-1, migration 0091, D-1179) — the one writer of `cards.moved_to_at` and
 * `cards.moved_to_index`. ★'s shape: structure, not a card edit, so no `updated_at` and no revision; `updateCard` calls it too,
 * when his edit gives a moved card another time or day.
 */

/** Put a card at a place in its day's list, or back at its own time (null) — both columns in one statement, or the table refuses. A card in the bin, or none: false. */
export function setMovedTo(db: Db, cardId: string, place: FeedPlace | null): boolean {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his move never lands on a mechanical card (SIM-4)
  return db.prepare(`UPDATE cards SET moved_to_index = ?, moved_to_at = ? WHERE id = ? AND ${visible('live')}`).run(place?.index ?? null, place?.at ?? null, cardId).changes === 1
}
