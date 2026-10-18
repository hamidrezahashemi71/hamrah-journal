import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { appendRevision, putBackRevision, revisionImage } from '../repository/card-revisions.ts'

/**
 * **Every card's history, put back by a restore** (0037, FIELD-1E, D-605) — inside the restore's one transaction, after
 * the cards and their images. The file's rows go back as they were recorded, id, time and actor and all (owner's
 * answer to Q4). **A card the file holds no revision 0 for** — every card of a file from before 0037, or of a file
 * whose history is missing — gets one now, by `restore`, dated its `created_at`, from the values and images it comes
 * back with: missing history never refuses a restore.
 */
export function putBackRevisionRows(db: Db, journal: Backup): void {
  const revisions = journal.card_revisions ?? []
  for (const revision of revisions) putBackRevision(db, revision)

  const created = new Set(revisions.filter((revision) => revision.seq === 0).map((revision) => revision.card_id))
  for (const card of journal.cards) {
    if (created.has(card.id)) continue
    const images = journal.card_images.filter((image) => image.card_id === card.id).sort((a, b) => a.sort_index - b.sort_index || a.id.localeCompare(b.id))
    appendRevision(db, { card, before: null, written: { by: 'restore' }, at: card.created_at, imagesAdded: images.map(revisionImage) })
  }
}
