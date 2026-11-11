import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'
import { z } from 'zod'

import { folderBytes, listBackupSummaries } from '../backup/catalog.ts'
import type { DailyBackup } from '../backup/daily.ts'
import { takeBackupIfChanged } from '../backup/export.ts'
import { previewRestore, restoreBackup, restoreNewestBackup } from '../backup/restore.ts'
import { BACKUPS_KEPT } from '../backup/store.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'
import { countDeletedCards } from '../repository/deleted-cards.ts'

/**
 * Backup and restore (SPEC.md §2), mounted at `/api/backups` by `app.ts`.
 *
 * Moved out of `app.ts` in 14d, when the routes grew from three to four and `app.ts` sat at its
 * line ceiling (D-215). Errors thrown here reach `app.ts`' `onError`, so a `BackupRefused` is still
 * the 400 with a sentence and a real fault still its 500 (D-025).
 *
 * **Writes here never take an automatic backup** — `app.ts` skips this prefix. A manual backup is a
 * backup already, and a restore takes its own snapshot into `_pre-restore`; an automatic one after a
 * restore would push a good copy out of the seven at the one moment he is relying on them.
 */

export interface BackupRouteDeps {
  db: Db
  mediaRoot: string
  dataRoot: string
  backupsRoot: string
  now: () => Date
  dailyBackup: DailyBackup | undefined
  /** Which journal restores: a backup of the other's accounts is refused (SIM-D7). WORK when absent. */
  instance?: JournalInstance
}

/**
 * A backup's folder name. Shape only — the real gate is `findBackup`, which accepts nothing that is
 * not in the listing. Checked here as well so a malformed name is a 400 before the disk is read.
 */
const RestoreQuerySchema = z.object({
  name: z.string().regex(/^backup-\d{8}T\d{6}Z$/).optional(),
})

export function backupRoutes({ db, mediaRoot, dataRoot, backupsRoot, now, dailyBackup, instance = 'WORK' }: BackupRouteDeps) {
  return new Hono()
    /**
     * "What would a restore of the newest do" — the journal's counts beside the newest backup's,
     * read when asked (D-048). Unchanged since 11a; the picker's rows come from `/list`.
     */
    .get('/', (c) => c.json(previewRestore(db, backupsRoot)))

    /**
     * **Back up now — unless the newest backup already holds exactly this journal** (21C).
     *
     * `201` when a folder was written, `200` when there was nothing to write: created, or not. The body
     * says which, and when the one that already holds it was taken, so the screen can state the fact
     * rather than report a non-event as a success.
     */
    .post('/', (c) => {
      const outcome = takeBackupIfChanged(db, backupsRoot, mediaRoot, now())
      return outcome.written ? c.json(outcome, 201) : c.json(outcome, 200)
    })

    /**
     * Every backup, newest first, each with what it holds (14d, D-214), how many are kept, and
     * whether today's automatic backup failed. `daily.enabled` is false only for an app built
     * without the trigger — the tests' default; a start always passes one (`start/journal.ts`).
     */
    .get('/list', (c) =>
      c.json({
        kept: BACKUPS_KEPT,
        backups: listBackupSummaries(backupsRoot),
        daily: { enabled: dailyBackup !== undefined, ...(dailyBackup?.status() ?? { failure: null }) },
      }),
    )

    /**
     * How large the data folder is and how many deleted cards it keeps (14g §6) — so he can look instead of
     * wondering. Read only; nothing here removes anything.
     */
    .get('/storage', (c) => c.json({ bytes: folderBytes(dataRoot), deletedCards: countDeletedCards(db) }))

    /**
     * Replace the journal with a backup: the one named, or — with no name, as before 14d — the
     * newest. The client always names it, so the backup restored is the one the dialog described.
     *
     * No try/catch, deliberately: the restore throws a typed `BackupRefused` for a person's problem
     * and anything else is a real fault that must stay loud (D-025).
     */
    .post('/restore', zValidator('query', RestoreQuerySchema), (c) => {
      const { name } = c.req.valid('query')
      return c.json(
        name === undefined
          ? restoreNewestBackup(db, backupsRoot, mediaRoot, now(), instance)
          : restoreBackup(db, backupsRoot, mediaRoot, now(), name, instance),
      )
    })
}
