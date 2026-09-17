import fs from 'node:fs'
import path from 'node:path'

import type { BackupTrigger } from '../../shared/schemas/backup.ts'
import { BACKUPS_KEPT, listBackups, readBackupJournal } from './store.ts'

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

export interface CardInBackups {
  /** How many kept backups hold the card — each holds its screenshots too, since a backup copies every one. */
  holding: number
  /** How many are kept at most, `BACKUPS_KEPT`. */
  kept: number
  /** The `created_at` of the oldest that holds it — the first to be pushed out — or null when none does. */
  oldest: string | null
}

/**
 * **Which kept backups still hold one card** (14g, D-225) — what a permanent delete's confirmation states.
 *
 * Counted, not assumed. `BACKUPS_KEPT` counts backups, not days — a press of "Back up now" spends one — and a card
 * written, deleted and destroyed after today's automatic backup is in **none**. A sentence saying "existing backups
 * still hold it" would be false exactly then. A backup that cannot be read holds nothing that could be restored.
 */
export function backupsHoldingCard(backupsRoot: string, cardId: string): CardInBackups {
  const created: string[] = []
  for (const stored of listBackups(backupsRoot)) {
    try {
      const journal = readBackupJournal(stored)
      if (journal.cards.some((card) => card.id === cardId)) created.push(journal.created_at)
    } catch {
      // Damaged: listed as such by the picker, and no help to this card.
    }
  }
  return { holding: created.length, kept: BACKUPS_KEPT, oldest: created.at(-1) ?? null }
}

/**
 * **How large the data folder is, in bytes** (14g §6) — the database, its WAL, the screenshots and every kept backup.
 * Read when the panel asks; a file that vanishes mid-walk (a prune, a WAL checkpoint) is simply not counted.
 */
export function folderBytes(root: string): number {
  if (!fs.existsSync(root)) return 0
  let total = 0
  for (const entry of fs.readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    try {
      total += fs.statSync(path.join(entry.parentPath, entry.name)).size
    } catch {
      // Gone since the listing.
    }
  }
  return total
}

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
