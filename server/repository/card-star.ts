import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'
import { getCard } from './cards.ts'
import { refuseOwnerOnTwinCard } from './mechanical-refusals.ts'

/**
 * **★ on a live card** (migration 0036, FIELD-1D, D-594) — the one writer of `cards.starred`. One click, no confirm,
 * and **not a card edit**: `updated_at` stays as it was, so a day sync's fingerprint of a hand-written card
 * (`HandWrittenTwin.updated_at`) is untouched, and FIELD-1E's history has nothing to record. A card in the bin is
 * not starred from here (null): the bin's row is restored as it was.
 */
export function setStarred(db: Db, cardId: string, starred: boolean): Card | null {
  refuseOwnerOnTwinCard(db, cardId, 'owner') // his star never lands on a mechanical card (SIM-4)
  const changed = db.prepare(`UPDATE cards SET starred = ? WHERE id = ? AND ${visible('live')}`).run(starred ? 1 : 0, cardId)
  return changed.changes === 0 ? null : getCard(db, cardId)
}
