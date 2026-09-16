import type { BackupTrigger } from '../../shared/schemas/backup.ts'
import { listBackups, readBackupJournal } from './store.ts'

/**
 * **The backups there are to choose from, each described by what it holds** (14d, D-214).
 *
 * The picker exists because automatic backups are taken without him looking, so the newest is the
 * one most likely to contain the mistake he is recovering from. Choosing between timestamps alone
 * would be choosing blind; each entry carries its counts, read from its own `journal.json`, so two
 * days can be told apart by what was in them.
 *
 * Every entry is read through `readBackupJournal` — the same validation a restore applies — so the
 * picker cannot offer a backup the restore would then refuse for its shape.
 *
 * **A backup that cannot be read is listed, not thrown.** One damaged folder among seven must not
 * take the other six off the screen on the day they are needed. It is shown as damaged, with the
 * reason, and it cannot be chosen.
 */

export interface ReadableBackup {
  name: string
  created_at: string
  /** A file written before 14d has none, and was taken by the button. */
  trigger: BackupTrigger
  accounts: number
  cards: number
  images: number
}

export interface DamagedBackup {
  name: string
  damaged: string
}

export type BackupSummary = ReadableBackup | DamagedBackup

/** Newest first, the same order the rotation prunes in. */
export function listBackupSummaries(backupsRoot: string): BackupSummary[] {
  return listBackups(backupsRoot).map((stored): BackupSummary => {
    try {
      const journal = readBackupJournal(stored)
      return {
        name: stored.name,
        created_at: journal.created_at,
        trigger: journal.trigger ?? 'manual',
        accounts: journal.accounts.length,
        cards: journal.cards.length,
        images: journal.card_images.length,
      }
    } catch (cause: unknown) {
      return { name: stored.name, damaged: cause instanceof Error ? cause.message : String(cause) }
    }
  })
}
