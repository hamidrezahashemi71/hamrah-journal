import type { JournalInstance } from '../../shared/sim/instance.ts'
import fs from 'node:fs'
import path from 'node:path'

import { mediaPathsOf, type Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles, resolveMediaPath } from '../media/storage.ts'
import { countJournal, deleteAllAccounts } from '../repository/accounts.ts'
import { listAllOffsets, putBackOffset } from '../repository/broker-clock-offsets.ts'
import { putBackNesting, unnested } from '../repository/card-attachments.ts'
import { createCardImage, listAllCardImages } from '../repository/card-images.ts'
import { AS_RECORDED } from '../repository/card-revisions.ts'
import { putBackRevisionRows } from './restore-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { putBackClosure } from '../repository/plan-closures.ts'
import { takeBackup } from './export.ts'
import { putBackAccounts } from './restore-accounts.ts'
import { putBackGuardRows } from './restore-guard.ts'
import { putBackTagRows } from './restore-tags.ts'
import { putBackExecutorRows, refuseLosingLiveOrders } from './restore-executor.ts'
import { lessonLinksOf, putBackJournalLists } from './restore-journal-lists.ts'
import { putBackWaitTasks } from './restore-wait-tasks.ts'
import { putBackAiThreads } from './restore-ai-threads.ts'
import { putBackSigaEngineRows } from './restore-siga-engine.ts'
import { putBackCardFacts } from './card-facts.ts'
import { putBackSim4Rows } from './restore-sim4.ts'
import { putBackSigcRows } from './restore-sigc.ts'
import { linkedCardsLast, withRecordedRefs } from './restore-order.ts'
import { BackupRefused } from './refusal.ts'
import { refuseOtherInstance } from './restore-instance.ts'
import { backupMediaPath, findBackup, newestBackup, readBackupJournal, type StoredBackup } from './store.ts'

/**
 * Putting a backup back.
 *
 * ## Restore is REPLACE, and it says so
 *
 * Three semantics were available and two of them are worse:
 *
 * - **Merge** has to decide what an id collision means. Every answer is a guess about intent, and
 *   the wrong guess writes a journal that is neither the backup nor what was there — a state no
 *   one asked for and nothing can undo.
 * - **Refuse if the journal is non-empty** is safe and useless. The situation that sends someone
 *   to a restore is almost never an empty database; it is a database with the *wrong* things in
 *   it. A restore that only works when it is not needed is a feature-shaped nothing.
 * - **Replace** is the one that is honest about what it does. It is also the most destructive
 *   action in the application — more so than deleting an account, because it takes everything —
 *   so it is confirmed with true counts on both sides (SPEC.md §5, rule 6) and it takes a
 *   snapshot of what it is about to destroy.
 *
 * ## The order, and why each step is where it is
 *
 * 1. **Validate the whole file first, touching nothing.** Schema, referential integrity, and
 *    every media file present in the backup folder. One missing screenshot refuses the entire
 *    restore. This is the case the feature exists for: rows pointing at files nobody copied would
 *    restore cleanly, render broken images, and look like a success.
 * 2. **Snapshot the current journal**, before a row or a file is touched.
 * 3. **Copy the backup's media into the media root** — files before rows, the mirror of the
 *    delete order and correct for the same reason (ARCHITECTURE.md §5). A row must never point at
 *    a file that is not there yet.
 * 4. **One transaction**: empty the journal, insert the backup's rows. A failure here leaves the
 *    journal that was there, not an empty one.
 * 5. **Sweep the files the old rows used** — rows first, then files, and only the ones the new
 *    journal does not also use. See `sweepable` below; this is the subtle step.
 */

export interface RestorePreview {
  /** The newest backup, or null when none has been taken. */
  backup: { name: string; created_at: string; accounts: number; cards: number; images: number } | null
  /** What is in the journal right now — what a restore would replace. */
  journal: { accounts: number; cards: number; images: number }
}

export interface RestoreResult {
  restored: { accounts: number; cards: number; images: number }
  replaced: { accounts: number; cards: number; images: number }
  /** Where the pre-restore snapshot went, so the report can say it exists. */
  snapshot: string
}

/** Pre-restore snapshots live under the backups root but outside the rotation it prunes. */
export function snapshotRoot(backupsRoot: string): string {
  return path.join(backupsRoot, '_pre-restore')
}

/**
 * What the confirmation needs to state truthfully before it is answered.
 *
 * The same pattern as `/api/accounts/:id/counts` (D-048): a real query, read at the moment the
 * question is asked, rather than a number the client happens to be holding. A confirmation whose
 * sentence is assembled from stale state is a confirmation for a different action.
 */
export function previewRestore(db: Db, backupsRoot: string): RestorePreview {
  const journal = countJournal(db)
  const newest = newestBackup(backupsRoot)

  if (newest === null) {
    return { backup: null, journal }
  }

  const backup = readBackupJournal(newest)
  return {
    backup: {
      name: newest.name,
      created_at: backup.created_at,
      accounts: backup.accounts.length,
      cards: backup.cards.length,
      images: backup.card_images.length,
    },
    journal,
  }
}

/**
 * Every file the backup claims, checked to actually be in the backup folder.
 *
 * Deliberately collects **all** the missing ones rather than throwing on the first. Someone
 * looking at a damaged backup needs to know whether it lost one file or four hundred — those are
 * different situations with different answers, and reporting them one restore attempt at a time
 * would be a cruel way to find out.
 */
function missingFiles(backup: StoredBackup, journal: Backup): string[] {
  return mediaPathsOf(journal.card_images).filter(
    (relativePath) => !fs.existsSync(backupMediaPath(backup, relativePath)),
  )
}

/**
 * The files to unlink after a restore: the ones the old journal used and the new one does not.
 *
 * **Not simply "the old files".** Restoring a backup of the current state — which is exactly what
 * someone does to undo a mistake made since that backup — produces an old set and a new set that
 * overlap almost entirely. Unlinking the old set wholesale would delete the very files step 3
 * had just copied in, leaving every restored row pointing at nothing: a restore that reports
 * success and destroys the screenshots. The set difference is the whole defence.
 */
function sweepable(oldPaths: readonly string[], newPaths: readonly string[]): string[] {
  const kept = new Set(newPaths)
  return [...new Set(oldPaths)].filter((relativePath) => !kept.has(relativePath))
}

export function restoreNewestBackup(db: Db, backupsRoot: string, mediaRoot: string, now: Date, instance: JournalInstance = 'WORK'): RestoreResult {
  const stored = newestBackup(backupsRoot)
  if (stored === null) {
    throw new BackupRefused('there is no backup to restore — take one first')
  }
  return restoreStoredBackup(db, stored, backupsRoot, mediaRoot, now, instance)
}

/**
 * **The backup he chose, by its folder name** (14d, D-214) — what the picker always sends. With
 * automatic backups the newest can change while the confirmation is open, and a restore must put
 * back the backup whose counts the dialog showed. `findBackup` matches the name against the listing,
 * so anything that is not a backup in the rotation is refused before a byte moves.
 */
export function restoreBackup(db: Db, backupsRoot: string, mediaRoot: string, now: Date, name: string, instance: JournalInstance = 'WORK'): RestoreResult {
  const stored = findBackup(backupsRoot, name)
  if (stored === null) {
    throw new BackupRefused(
      `there is no backup called ${name} any more — reload the list and choose again. Nothing has been changed.`,
    )
  }
  return restoreStoredBackup(db, stored, backupsRoot, mediaRoot, now, instance)
}

function restoreStoredBackup(db: Db, stored: StoredBackup, backupsRoot: string, mediaRoot: string, now: Date, instance: JournalInstance): RestoreResult {
  // ── 1. Validate the whole thing before touching anything ──────────────────────────────────
  // `readBackupJournal` covers the schema and the internal references; this covers the disk.
  const journal = readBackupJournal(stored)
  refuseOtherInstance(journal, instance) // a SIM account never enters his journal, nor his into the simulator (SIM-D7)
  const missing = missingFiles(stored, journal)
  if (missing.length > 0) {
    const examples = missing.slice(0, 3).join(', ')
    throw new BackupRefused(
      `${stored.name} is missing ${String(missing.length)} of its ${String(mediaPathsOf(journal.card_images).length)} image files (${examples}${missing.length > 3 ? ', …' : ''}). ` +
        'Nothing has been changed — a restore that put back rows pointing at files that are not there would look like it worked.',
    )
  }

  // Read the current journal's paths BEFORE anything deletes its rows — after the transaction there is nothing left to ask.
  refuseLosingLiveOrders(db, journal, now) // an order live in MetaTrader the file does not hold would be forgotten (M4)
  const replaced = countJournal(db)
  const oldPaths = mediaPathsOf(listAllCardImages(db))
  // The broker clock's history cascades with the accounts the transaction deletes. Read it first, so a restore keeps
  // every measurement of an account it puts back — even from a backup taken before the history existed (D-351).
  const measurements = listAllOffsets(db)
  const lessonLinks = lessonLinksOf(db) // each lesson's card and tags: the wipe SET NULLs the one and takes the other, and a file from before 0059 holds neither (D-917, D-1084)
  const newPaths = mediaPathsOf(journal.card_images)

  // ── 2. Snapshot what is about to be destroyed ─────────────────────────────────────────────
  // Before the first byte moves. If any of what follows goes wrong in a way the transaction
  // cannot undo, this is the way back.
  const snapshot = takeBackup(db, snapshotRoot(backupsRoot), mediaRoot, now, 'pre-restore')

  // ── 3. Files before rows ──────────────────────────────────────────────────────────────────
  const copied: string[] = []
  try {
    for (const relativePath of newPaths) {
      const target = resolveMediaPath(mediaRoot, relativePath)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.copyFileSync(backupMediaPath(stored, relativePath), target)
      copied.push(relativePath)
    }

    // ── 4. One transaction: out with the old rows, in with the backup's ─────────────────────
    db.transaction(() => {
      deleteAllAccounts(db)
      const cards = putBackAccounts(db, journal, now) // with its definitions (0027), and the setups and AI sources (0029)
      for (const card of linkedCardsLast(withRecordedRefs(cards))) createCard(db, unnested(card), 'as-recorded') // 'as-recorded': a live trade may point at a plan he deleted, the link the soft delete keeps (D-218); nesting after the revisions; refs as recorded, or as 0067 gives them (D-975)
      for (const image of journal.card_images) createCardImage(db, image, AS_RECORDED)
      // Closed plans after their cards; the file's own only — they belong to cards, which the file replaces (D-359).
      for (const closure of journal.plan_closures ?? []) putBackClosure(db, closure)
      // The live guard's rows (0018 onward): the file's own only, as the cards are — all went with the accounts above.
      putBackWaitTasks(db, journal) // his waiting list, when the file holds it (0047) — before the reminders, which may be a task's
      putBackGuardRows(db, journal, now)
      putBackTagRows(db, journal) // his tags, then the cards' (0036)
      putBackRevisionRows(db, journal) // every card's history, a revision 0 for a card the file has none for (0037)
      putBackNesting(db, cards) // what each card is drawn under, and a #live's revision — now that all of both are in (0057)
      putBackJournalLists(db, journal, lessonLinks) // his session notes (0039) and lesson library (0059), when the file holds them — after the cards
      putBackExecutorRows(db, journal) // the executor's ledger and the sweep's decisions, after their cards (0044)
      putBackAiThreads(db, journal) // «گفت‌وگو»'s days, after the cards a saved answer names (0048)
      putBackSigaEngineRows(db, journal) // what plans' rules met, and the labels — after their cards, signals and answers (0053)
      putBackCardFacts(db, journal) // breakout snapshots (0054), context answers (0060), the 09:30 prep (0061), the day's routine (0062), after the cards
      putBackSim4Rows(db, journal) // the mechanical player's twins and plays, after their accounts and plans (0055)
      putBackSigcRows(db, journal) // SIG-C's weekly runs and reconciliations, after their accounts, trades and signals (0056)
      // The backup's measurements, then the journal's own for every account restored; one key is never written twice.
      const restoredAccounts = new Set(journal.accounts.map((account) => account.id))
      for (const row of journal.broker_clock_offsets ?? []) putBackOffset(db, row)
      for (const row of measurements.filter((one) => restoredAccounts.has(one.account_id))) putBackOffset(db, row)
    })()
  } catch (cause: unknown) {
    // The rows rolled back; the files did not. Remove the ones this attempt introduced, but not
    // any that the journal still in place is using — `sweepable` in the other direction.
    deleteMediaFiles(mediaRoot, sweepable(copied, oldPaths))
    throw cause
  }

  // ── 5. Rows first, then files — and only the ones nothing points at any more ───────────────
  deleteMediaFiles(mediaRoot, sweepable(oldPaths, newPaths))

  return {
    restored: {
      accounts: journal.accounts.length,
      cards: journal.cards.length,
      images: journal.card_images.length,
    },
    replaced,
    snapshot: snapshot.backup.name,
  }
}
