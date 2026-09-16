import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { takeBackup } from './export.ts'
import { backupFolderName, listBackups, readBackupJournal } from './store.ts'

/**
 * **The automatic backup: the first successful write of each local day takes one** (14d, D-212).
 *
 * ## Driven by writes, never by a clock
 *
 * The server runs from logon, so a timer was possible. It is not used, for two reasons that are
 * the same reason. A timer fires on days nothing was written, and every backup it takes of an
 * unchanged journal pushes a *different* good copy out of the seven kept (`BACKUPS_KEPT`) — an
 * idle week would leave seven copies of one day. And a timer fires while he is not there; a write
 * is, by definition, the moment the journal changed. So: no timer, no interval, nothing scheduled.
 * `afterWrite` is called by the HTTP layer after a write has committed, and does nothing on most
 * calls.
 *
 * ## "The day" is the local calendar day
 *
 * `localDay` — the machine's own clock, the same function a card with no day is filed under. A
 * backup's `created_at` carries the local digits of the moment it was taken, so its first ten
 * characters are that same local day with no `Date` parsing (D-041). This is the calendar day of
 * the *write*, not the `day` the card is filed under: a card back-filled onto last Tuesday is still
 * today's change to the journal. The ⚠ banner's independence of `day` and `occurred_at` is untouched.
 *
 * ## After the write, and never instead of it
 *
 * The write has already committed when this runs. A backup that throws — a full disk, a screenshot
 * missing from `media/` (which `writeBackup` refuses to copy around, rightly) — is logged and
 * recorded for the backup panel, and the request that caused it still answers with the card. He is
 * recording a trade; a disk problem must not cost him the card.
 *
 * **After the response, not before it.** `app.ts` calls this on the next turn of the event loop, so the
 * save he is waiting on never waits for a copy of every screenshot — a hang there invites a second
 * press, and a second card (`data-integrity-reviewer`, 14d). It is still the write that triggers it.
 *
 * **One attempt per day per server run.** A damaged journal would otherwise make every write of the
 * day repeat a full copy and fail again. "Back up now" is the retry, and a restart tries again on
 * the next write.
 */

/** A backup that was due and did not happen. */
export interface DailyBackupFailure {
  /** The local day it was taken for. */
  day: string
  /** When it was tried, with its offset. */
  at: string
  /** The error, as thrown — a server sentence, English (D-159). */
  message: string
}

export interface DailyBackupStatus {
  /** Until any backup is taken after it — the button, or the next day's first write. */
  failure: DailyBackupFailure | null
}

export interface DailyBackup {
  /** Call once a write has committed. Never throws. */
  afterWrite: () => void
  status: () => DailyBackupStatus
}

export interface DailyBackupDeps {
  db: Db
  backupsRoot: string
  mediaRoot: string
  now: () => Date
  /** Where a failure is reported. The console in production; a spy in tests. */
  log?: (message: string) => void
}

/**
 * Whether `today` already has a backup, given the `created_at` of every readable backup kept.
 *
 * A backup taken by the button counts: the day's copy exists, and a second one would only push an
 * older good copy out. An unreadable backup does not count — the day gets a real one. **Any** kept
 * backup, not only the newest: with the clock set back, a backup taken today is named *older* than one
 * stamped in the future, and asking only the newest would take another on every restart
 * (`data-integrity-reviewer`, 14d).
 */
export function isDayCovered(today: string, createdAts: readonly string[]): boolean {
  return createdAts.some((createdAt) => createdAt.slice(0, 10) === today)
}

/** The `created_at` of every kept backup that can be read. Seven small reads, about once a day. */
function keptCreatedAts(backupsRoot: string): string[] {
  return listBackups(backupsRoot).flatMap((stored) => {
    try {
      return [readBackupJournal(stored).created_at]
    } catch {
      return []
    }
  })
}

export function createDailyBackup({
  db,
  backupsRoot,
  mediaRoot,
  now,
  log = (message) => { console.error(message) },
}: DailyBackupDeps): DailyBackup {
  // The last day this run has already settled — covered, taken, or tried and failed. Kept in memory so
  // that every write after the first of the day costs one string comparison and no disk read.
  let settledDay: string | null = null
  let failure: DailyBackupFailure | null = null
  // The folder name a backup taken at the failed moment would have had: any kept backup that sorts after
  // it was taken later, so the failure is behind him — on the same day or any later one.
  let failedAsName = ''

  return {
    afterWrite() {
      const at = now()
      const today = localDay(at)
      if (settledDay === today) return
      settledDay = today

      try {
        if (isDayCovered(today, keptCreatedAts(backupsRoot))) return
        takeBackup(db, backupsRoot, mediaRoot, at, 'daily')
        failure = null
      } catch (cause: unknown) {
        const message = cause instanceof Error ? cause.message : String(cause)
        failure = { day: today, at: nowIsoWithOffset(at), message }
        failedAsName = backupFolderName(at)
        log(`automatic backup for ${today} failed — the write itself was kept: ${message}`)
      }
    },

    status() {
      // `>=`: the failed attempt left no folder, so one with its very name was written after it.
      const newer = listBackups(backupsRoot).some((stored) => stored.name >= failedAsName)
      return { failure: failure === null || newer ? null : failure }
    },
  }
}
