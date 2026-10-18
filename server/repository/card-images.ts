import { CardImageSchema, type CardImage } from '../../shared/schemas/card-image.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles } from '../media/storage.ts'
import { appendRevision, AS_RECORDED, revisionImage, type AsRecorded, type WrittenBy } from './card-revisions.ts'
import { visible } from './card-visibility.ts'

/** All SQL for `card_images`. See accounts.ts for the conventions this file follows. */

const COLUMNS =
  'id, card_id, file_path, thumb_path, original_name, mime_type, byte_size, width, height, sort_index, created_at'

/**
 * An image onto a card — and «تصویر اضافه شد» in its history, joining the revision of the save it came with when the
 * caller names it (FIELD-1E, Q2, D-604). A restore's row (`AS_RECORDED`) appends nothing: the file's history goes back.
 */
export function createCardImage(db: Db, image: CardImage, written: WrittenBy | AsRecorded): CardImage {
  const row = CardImageSchema.parse(image)
  db.transaction(() => {
    db.prepare(
      `INSERT INTO card_images (${COLUMNS})
       VALUES (@id, @card_id, @file_path, @thumb_path, @original_name, @mime_type,
               @byte_size, @width, @height, @sort_index, @created_at)`,
    ).run(row)
    if (written !== AS_RECORDED) appendRevision(db, { cardId: row.card_id, written, at: row.created_at, imagesAdded: [revisionImage(row)] })
  })()
  return row
}

export function getCardImage(db: Db, id: string): CardImage | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM card_images WHERE id = ?`).get(id)
  return row === undefined ? null : CardImageSchema.parse(row)
}

export function listImagesByCard(db: Db, cardId: string): CardImage[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM card_images WHERE card_id = ? ORDER BY sort_index, id`)
    .all(cardId)
  return rows.map((row) => CardImageSchema.parse(row))
}

/**
 * Every image for a set of cards, keyed by card id — what a day page needs in one query.
 *
 * A day renders every card it holds, so asking per card is an N+1 that grows with how much was
 * written that day. This is the same shape the day route already uses for balances.
 *
 * An empty list of cards means an empty result, not `IN ()` — which is a syntax error in SQLite.
 */
export function listImagesByCards(db: Db, cardIds: readonly string[]): Record<string, CardImage[]> {
  const byCard: Record<string, CardImage[]> = {}
  if (cardIds.length === 0) return byCard

  const placeholders = cardIds.map(() => '?').join(', ')
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS} FROM card_images
        WHERE card_id IN (${placeholders})
        ORDER BY card_id, sort_index, id`,
    )
    .all(...cardIds)

  for (const row of rows) {
    const image = CardImageSchema.parse(row)
    ;(byCard[image.card_id] ??= []).push(image)
  }
  return byCard
}

/**
 * Every image row in the journal, for a backup. Ordered stably — see `listAllCards` for why a
 * serialisation order is not the same thing as a reading order.
 */
export function listAllCardImages(db: Db): CardImage[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM card_images ORDER BY card_id, sort_index, id`)
    .all()
  return rows.map((row) => CardImageSchema.parse(row))
}

/** The highest `sort_index` among a card's images, or null when it has none. */
export function getMaxImageSortIndex(db: Db, cardId: string): number | null {
  const row = db
    .prepare('SELECT MAX(sort_index) AS max_sort_index FROM card_images WHERE card_id = ?')
    .get(cardId) as { max_sort_index: number | null }
  return row.max_sort_index
}

/**
 * Put a card's images in the given order (SPEC.md §2 — reorder).
 *
 * `orderedIds` must be exactly that card's images: same ids, same count. Anything else is
 * refused rather than partially applied, because the two ways to be lenient are both wrong.
 * Ignoring an unknown id would silently reorder a *subset* and leave the rest at indexes that
 * now collide; accepting a foreign id would move an image out of the card it belongs to. A
 * caller sending the wrong list has a bug, and a 400 says so.
 *
 * One transaction, so no reader ever sees two images sharing an index.
 */
export function reorderCardImages(db: Db, cardId: string, orderedIds: readonly string[]): CardImage[] {
  const apply = db.transaction((ids: readonly string[]) => {
    const current = db
      .prepare('SELECT id FROM card_images WHERE card_id = ? ORDER BY sort_index, id')
      .all(cardId) as { id: string }[]

    const held = new Set(current.map((row) => row.id))
    const wanted = new Set(ids)

    if (wanted.size !== ids.length) {
      throw new Error('the new image order repeats an id')
    }
    if (held.size !== wanted.size || [...wanted].some((id) => !held.has(id))) {
      throw new Error("the new image order is not exactly this card's images")
    }

    const reindex = db.prepare('UPDATE card_images SET sort_index = ? WHERE id = ?')
    ids.forEach((id, index) => {
      reindex.run(index, id)
    })
  })

  apply(orderedIds)
  return listImagesByCard(db, cardId)
}

/**
 * How many images a card carries — the number its delete confirmation states (SPEC.md §5).
 *
 * A card that does not exist has no images, so this answers 0 rather than throwing: the caller
 * that cares about the difference (the route) checks the card itself and 404s.
 */
export function countImagesByCard(db: Db, cardId: string): number {
  const row = db
    .prepare('SELECT COUNT(*) AS images FROM card_images WHERE card_id = ?')
    .get(cardId) as { images: number }
  return row.images
}

/**
 * Delete one image: its row, its file, its thumbnail — and re-index the siblings so the
 * remaining images stay 0,1,2… with no hole (SPEC.md §5).
 *
 * The re-index happens inside the same transaction as the delete, so a reader can never see
 * a gap. The files are unlinked after it commits, in that order, for the reason in §5.
 */
export function deleteCardImage(db: Db, mediaRoot: string, id: string, written: WrittenBy, at: string): boolean {
  const remove = db.transaction((imageId: string) => {
    // Only an image of a live card (14e, D-218): a deleted card keeps every image for its restore, and this route is
    // the one image write that does not go through the filtered `getCard` first — `data-integrity-reviewer` found it.
    const target = db
      .prepare(
        `SELECT i.card_id, i.file_path, i.thumb_path, i.original_name
           FROM card_images i
           JOIN cards c ON c.id = i.card_id
          WHERE i.id = ? AND ${visible('live', 'c')}`,
      )
      .get(imageId) as { card_id: string; file_path: string; thumb_path: string | null; original_name: string | null } | undefined

    if (target === undefined) return null

    db.prepare('DELETE FROM card_images WHERE id = ?').run(imageId)
    // «تصویر حذف شد» with the name it came with — its file is gone after this (rule 5), so no picture (Q2).
    appendRevision(db, { cardId: target.card_id, written, at, imagesRemoved: [revisionImage(target)] })

    const siblings = db
      .prepare('SELECT id FROM card_images WHERE card_id = ? ORDER BY sort_index, id')
      .all(target.card_id) as { id: string }[]

    const reindex = db.prepare('UPDATE card_images SET sort_index = ? WHERE id = ?')
    siblings.forEach((sibling, index) => {
      reindex.run(index, sibling.id)
    })

    return target
  })

  const target = remove(id)
  if (target === null) return false

  deleteMediaFiles(mediaRoot, [target.file_path, target.thumb_path])
  return true
}
