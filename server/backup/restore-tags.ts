import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackCardTag, putBackTag } from '../repository/tags.ts'

/**
 * **His tags and the cards that carry them, put back by a restore** (0036, FIELD-1D, D-593) — inside the restore's one
 * transaction, after the accounts and the cards, each child after its parent. The file's own only: every tag went with
 * its account a moment ago. A file from before 0036 holds neither, and the journal is replaced as that file was
 * (D-541's rule); its cards come back unstarred, ★ being a column of the card (`.default(0)`).
 */
export function putBackTagRows(db: Db, journal: Backup): void {
  for (const tag of journal.tags ?? []) putBackTag(db, tag)
  for (const row of journal.card_tags ?? []) putBackCardTag(db, row)
}
