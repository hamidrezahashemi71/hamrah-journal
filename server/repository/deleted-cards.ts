import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { COLUMNS, ORDER } from './card-columns.ts'
import { visible } from './card-visibility.ts'

/**
 * **Deleting a card, and taking it back** (14e, D-218).
 *
 * On 2026-09-16 he deleted a `#plan` by mistake, read every word of the confirmation first, and nothing could bring it
 * back. The dialog was not the defect; the irreversibility was. So a delete is now a mark:
 *
 * - **the row stays**, so `card_images ON DELETE CASCADE` never fires — the image rows survive, and so do **the files
 *   on disk**, which the old delete unlinked after its transaction;
 * - `from_plan_card_id ON DELETE SET NULL` never fires either. Deleting a plan used to cut the link from the trade
 *   recorded from it, silently, and restoring the plan could not have put it back — the column is write-once and
 *   absent from the UPDATE. Nobody had filed that; it is fixed here by construction, not by design at the time.
 *
 * Nothing is ever purged today. A purge is a real `DELETE` — the cascade path this stopped using — and when it is
 * built it removes only what is older than the oldest kept backup, so nothing is destroyed that no backup holds.
 */

/**
 * Mark a live card deleted. Returns how many images it carries — the number its confirmation stated, all of which
 * are still there — or null when there is no such live card, which makes deleting twice a 404 rather than a
 * silent re-stamp of the instant.
 */
export function deleteCard(db: Db, id: string, deletedAt: string): number | null {
  const mark = db.transaction((cardId: string) => {
    const info = db
      .prepare(`UPDATE cards SET deleted_at = ? WHERE id = ? AND ${visible('live')}`)
      .run(deletedAt, cardId)
    if (info.changes === 0) return null

    const row = db.prepare('SELECT COUNT(*) AS images FROM card_images WHERE card_id = ?').get(cardId) as {
      images: number
    }
    return row.images
  })
  return mark(id)
}

/**
 * Put a deleted card back exactly as it was — same day, same position, same link, same images. Null when there is no
 * such deleted card. `updated_at` is left alone: restoring is not an edit, and the card's history should not say one
 * happened.
 */
export function restoreCard(db: Db, id: string): Card | null {
  const info = db.prepare(`UPDATE cards SET deleted_at = NULL WHERE id = ? AND ${visible('deleted')}`).run(id)
  if (info.changes === 0) return null
  return getCardInAnyState(db, id)
}

/** A day's deleted cards, in the day's own order, so each is shown where it stood. */
export function listDeletedCardsByDay(db: Db, accountId: string, day: string): Card[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM cards WHERE account_id = ? AND day = ? AND ${visible('deleted')} ${ORDER}`)
    .all(accountId, day)
  return rows.map((row) => CardSchema.parse(row))
}

/**
 * One card, deleted or not. **Not for anything a page shows** — `getCard` is. Its callers are the two that need a
 * row regardless of state: `restoreCard` returning what it restored, and a restore's link check, where a live trade
 * pointing at a deleted plan is the very link the soft delete exists to keep.
 */
export function getCardInAnyState(db: Db, id: string): Card | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM cards WHERE id = ?`).get(id)
  return row === undefined ? null : CardSchema.parse(row)
}
