import { CardImageSchema, type CardImage } from '../../shared/schemas/card-image.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles } from '../media/storage.ts'

/** All SQL for `card_images`. See accounts.ts for the conventions this file follows. */

const COLUMNS =
  'id, card_id, file_path, thumb_path, original_name, mime_type, byte_size, width, height, sort_index, created_at'

export function createCardImage(db: Db, image: CardImage): CardImage {
  const row = CardImageSchema.parse(image)
  db.prepare(
    `INSERT INTO card_images (${COLUMNS})
     VALUES (@id, @card_id, @file_path, @thumb_path, @original_name, @mime_type,
             @byte_size, @width, @height, @sort_index, @created_at)`,
  ).run(row)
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
export function deleteCardImage(db: Db, mediaRoot: string, id: string): boolean {
  const remove = db.transaction((imageId: string) => {
    const target = db
      .prepare('SELECT card_id, file_path, thumb_path FROM card_images WHERE id = ?')
      .get(imageId) as { card_id: string; file_path: string; thumb_path: string | null } | undefined

    if (target === undefined) return null

    db.prepare('DELETE FROM card_images WHERE id = ?').run(imageId)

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
