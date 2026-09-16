import {
  BACKUP_FORMAT_VERSION,
  BackupSchema,
  mediaPathsOf,
  type Backup,
  type BackupTrigger,
} from '../../shared/schemas/backup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listAllCardImages } from '../repository/card-images.ts'
import { listAllCards } from '../repository/cards.ts'
import { writeBackup, type StoredBackup } from './store.ts'

/**
 * Taking a backup.
 *
 * ## The whole reason this file reads rows instead of copying `hamrah.db`
 *
 * The database runs in WAL mode (`openDb`). Committed data sits in `hamrah.db-wal` until a
 * checkpoint, and SQLite is under no obligation to checkpoint on any particular schedule. On
 * 2026-09-12 this journal looked like:
 *
 *     hamrah.db       45 KB    last written 2026-09-10
 *     hamrah.db-wal  1.34 MB   last written 2026-09-12   <- 68 of the 69 accounts lived here
 *
 * Opening `hamrah.db` on its own showed **one account**. Two days and almost every row were in
 * the `-wal`. So a backup that copies the database file alone produces a snapshot that is
 * silently stale — and "silently" is the whole problem: the file is a valid SQLite database, it
 * opens, it reports no error, and it is simply missing everything recent.
 *
 * There are two ways to be correct. Checkpoint first (`PRAGMA wal_checkpoint(TRUNCATE)`) and then
 * copy the file, or do not read the file at all. **This reads rows through the open connection**,
 * which sees the WAL by definition, and is therefore immune by construction rather than by
 * remembering to run a pragma. The difference matters the day someone adds a second code path:
 * a forgotten checkpoint is invisible until a restore, which is the one moment nobody is in a
 * position to notice.
 *
 * An integration test pins it the hard way — write a row, back up with **no** checkpoint in
 * between, restore, and the row is there.
 */

/** The journal as a backup payload, read through the connection. */
export function exportJournal(db: Db, now: Date, trigger: BackupTrigger = 'manual'): Backup {
  return BackupSchema.parse({
    format_version: BACKUP_FORMAT_VERSION,
    created_at: nowIsoWithOffset(now),
    trigger,
    accounts: listAccounts(db),
    cards: listAllCards(db),
    card_images: listAllCardImages(db),
  })
}

export interface BackupResult {
  backup: StoredBackup
  created_at: string
  accounts: number
  cards: number
  images: number
}

/** Export, then write the folder. The counts come back so the UI can state what it saved. */
export function takeBackup(
  db: Db,
  backupsRoot: string,
  mediaRoot: string,
  now: Date,
  trigger: BackupTrigger = 'manual',
): BackupResult {
  const payload = exportJournal(db, now, trigger)
  const stored = writeBackup(backupsRoot, mediaRoot, payload, mediaPathsOf(payload.card_images), now)

  return {
    backup: stored,
    created_at: payload.created_at,
    accounts: payload.accounts.length,
    cards: payload.cards.length,
    images: payload.card_images.length,
  }
}
