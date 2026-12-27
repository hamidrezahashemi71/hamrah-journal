import { BACKUP_FORMAT_VERSION, BackupSchema, mediaPathsOf, type Backup, type BackupTrigger } from '../../shared/schemas/backup.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listAllAiSources } from '../repository/ai-sources.ts'
import { listAllLevelMoves } from '../repository/level-moves.ts'
import { listAllDayReviews, listAllSnapshots } from '../repository/day-reviews.ts'
import { listAllAlerts, listAllAlertVoids } from '../repository/alert-events.ts'
import { listAllPushes } from '../repository/alert-pushes.ts'
import { listAllDeletedTickets } from '../repository/deleted-tickets.ts'
import { listAllLegs, listAllLockDays } from '../repository/pyramid-facts.ts'
import { listAllOffsets } from '../repository/broker-clock-offsets.ts'
import { listAllClosures } from '../repository/plan-closures.ts'
import { listAllCardImages } from '../repository/card-images.ts'
import { listAllCards } from '../repository/cards.ts'
import { listAllGuardSettings } from '../repository/guard-settings.ts'
import { listConfirmationHistory, listEveryInstrument } from '../repository/instrument-records.ts'
import { listAllSetups } from '../repository/setups.ts'
import { newestBackup, readBackupJournal, writeBackup, type StoredBackup } from './store.ts'

import { listAllNewsIgnores } from '../repository/news-ignores.ts'
import { listAllPriceAlerts } from '../repository/price-alerts.ts'
import { listAllTelegramSends } from '../repository/telegram-sends.ts'
import { listAllReminders } from '../repository/reminders.ts'
import { listAllTelegramPrefs } from '../repository/telegram-prefs.ts'
import { listAllTelegramMutes, listAllTelegramSkips } from '../repository/telegram-skips.ts'
import { listAllRevisions } from '../repository/card-revisions.ts'
import { executorRowsOf } from './restore-executor.ts'
import { dayCallRowsOf } from './export-day-calls.ts'
import { listSessionNotes } from '../repository/session-notes.ts'
import { listAllWaitTasks } from '../repository/wait-tasks.ts'
import { listAllLessons } from '../repository/lessons.ts'
import { listAllImpressions } from '../repository/lesson-impressions.ts'
import { listAllLessonTags } from '../repository/lesson-tags.ts'
import { listAllAiMessages, listAllAiThreads } from '../repository/ai-threads.ts'
import { listAllContextProposals } from '../repository/context-proposals.ts'
import { listAllSignals } from '../repository/signals.ts'
import { listAllPlanConditionEvents } from '../repository/plan-condition-events.ts'
import { listAllQualityLabels } from '../repository/ai-quality-labels.ts'
import { cardFactsOf } from './card-facts.ts'
import { listAllMechanicalPlays } from '../repository/mechanical-plays.ts'
import { listAllSimPlayers } from '../repository/sim-players.ts'
import { sigcRowsOf } from './restore-sigc.ts'
import { listAllScanAccounts } from '../repository/scan-accounts.ts'
import { listAllPlanDoors } from '../repository/plan-door-accounts.ts'
import { listAllCardTags, listAllTags } from '../repository/tags.ts'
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
    broker_clock_offsets: listAllOffsets(db),
    plan_closures: listAllClosures(db),
    account_guard_settings: listAllGuardSettings(db),
    alert_events: listAllAlerts(db),
    alert_pushes: listAllPushes(db),
    alert_voids: listAllAlertVoids(db), // 0072 (D-1008)
    pyramid_legs: listAllLegs(db),
    profit_lock_days: listAllLockDays(db),
    deleted_card_tickets: listAllDeletedTickets(db),
    instruments: listEveryInstrument(db),
    instrument_confirmation_history: listConfirmationHistory(db),
    setups: listAllSetups(db),
    ai_sources: listAllAiSources(db),
    day_reviews: listAllDayReviews(db),
    day_review_snapshots: listAllSnapshots(db),
    price_alerts: listAllPriceAlerts(db),
    news_ignores: listAllNewsIgnores(db),
    telegram_sends: listAllTelegramSends(db),
    ...dayCallRowsOf(db), // 0033, 0038, 0043 — his day-context calls, moods and ended days
    position_level_moves: listAllLevelMoves(db), // 0034
    reminders: listAllReminders(db), // 0035
    telegram_skips: listAllTelegramSkips(db),
    telegram_prefs: listAllTelegramPrefs(db),
    telegram_mutes_today: listAllTelegramMutes(db),
    tags: listAllTags(db), // 0036
    card_tags: listAllCardTags(db),
    card_revisions: listAllRevisions(db), // 0037
    session_notes: listSessionNotes(db), wait_tasks: listAllWaitTasks(db), // 0039, 0047
    ai_threads: listAllAiThreads(db), ai_messages: listAllAiMessages(db), // 0048
    signals: listAllSignals(db), // 0052
    context_proposals: listAllContextProposals(db), // 0052
    plan_condition_events: listAllPlanConditionEvents(db), // 0053
    ai_quality_labels: listAllQualityLabels(db), ...cardFactsOf(db), // 0053; each card's breakout snapshot (0054), five context answers (0060), the 09:30 prep (0061)
    sim_players: listAllSimPlayers(db), mechanical_plays: listAllMechanicalPlays(db), // 0055 — the simulator's mechanical player
    ...sigcRowsOf(db), // 0056 — SIG-C's runs and reconciliations; 0063 — SIG-C-SHADOW's outcomes; 0064 — WATCH-1's days
    ...executorRowsOf(db), // 0044 — the executor's ledger and the sweeps; 0078 — the plans he holds by hand
    lessons: listAllLessons(db), lesson_impressions: listAllImpressions(db), lesson_tags: listAllLessonTags(db), // 0059 — MENTOR-1A's library and its log; 0082 its tags
    scan_accounts: listAllScanAccounts(db), plan_door_accounts: listAllPlanDoors(db), // 0093, 0098 — each account's market-snapshot switch, and its two plan doors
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

/**
 * **What a backup HOLDS, with the two fields that differ on every press removed** (21C).
 *
 * `created_at` is the moment it was taken and `trigger` is why, so two backups of an unchanged journal
 * differ in exactly those two and nothing else. Everything that remains is the journal itself.
 *
 * **Both sides come through `BackupSchema`** — this one from `exportJournal`, the other from
 * `readBackupJournal` — so the keys arrive in the schema's order on both, and this can be a string
 * comparison rather than a deep walk with its own idea of equality.
 *
 * **The media are not hashed, and do not need to be.** An image's path is `mediaRelativePath(id, …)`, one
 * path per row, written once and never rewritten in place; so an identical `card_images` list is an
 * identical set of files. If that ever stops being true, this comment is where it breaks.
 */
function contentsOf(backup: Backup): string {
  return JSON.stringify(Object.fromEntries(Object.entries(backup).filter(([key]) => !MOMENT_FIELDS.has(key))))
}

/**
 * The two fields a second backup of an unchanged journal differs in, and the only two left out above.
 *
 * **Named as an exclusion rather than listing what IS compared**, deliberately: a field added to
 * `BackupSchema` later is then compared from the day it exists, instead of being silently absent from the
 * comparison until someone notices that changing it no longer triggers a backup. `satisfies` is what makes
 * a renamed field a compile error here.
 */
const MOMENT_FIELDS: ReadonlySet<string> = new Set(['created_at', 'trigger'] satisfies (keyof Backup)[])

/**
 * A backup was written, or one identical to it already existed.
 *
 * `written: false` names the backup that already holds this journal, so the screen can say *when* rather
 * than only *no*.
 */
export type BackupOutcome =
  | { written: true; result: BackupResult }
  | { written: false; latest: { name: string; created_at: string; accounts: number; cards: number; images: number } }

/**
 * **Back up unless the newest backup already holds exactly this journal** (owner's finding, 2026-10-07:
 * the button wrote a new folder on every press, identical to the last).
 *
 * Skipping is not a refusal and it is not a failure — it is the honest answer that there was nothing to
 * save. The cost of not skipping is real: seven are kept (`BACKUPS_KEPT`), every one copies every
 * screenshot in full, and three idle presses push the copy he actually needs out of the rotation. That is
 * CLAUDE.md priority 2 — data is never lost — pointing the same way as the disk.
 *
 * **`takeBackup` above is untouched, and this is only reachable from the manual button.** The daily
 * trigger fires on a change, so it has nothing to skip; and the `_pre-restore` snapshot must be written
 * *every* time, because the journal is about to be replaced and "identical" is a claim about the moment
 * before, not after. A skip wired into `takeBackup` would have reached both.
 *
 * **An unreadable newest backup means WRITE.** A damaged copy is a reason to take a good one, never a
 * reason to decide there is nothing to do; `readBackupJournal` throws on a missing or malformed
 * `journal.json`, and that lands here as "not identical".
 */
export function takeBackupIfChanged(db: Db, backupsRoot: string, mediaRoot: string, now: Date): BackupOutcome {
  const payload = exportJournal(db, now)
  const newest = newestBackup(backupsRoot)

  if (newest !== null) {
    const held = readHeld(newest)
    if (held !== null && contentsOf(held) === contentsOf(payload)) {
      return {
        written: false,
        latest: {
          name: newest.name,
          created_at: held.created_at,
          accounts: held.accounts.length,
          cards: held.cards.length,
          images: held.card_images.length,
        },
      }
    }
  }

  const stored = writeBackup(backupsRoot, mediaRoot, payload, mediaPathsOf(payload.card_images), now)
  return {
    written: true,
    result: {
      backup: stored,
      created_at: payload.created_at,
      accounts: payload.accounts.length,
      cards: payload.cards.length,
      images: payload.card_images.length,
    },
  }
}

/** The newest backup's journal, or `null` when it cannot be read — which is a reason to write one. */
function readHeld(newest: StoredBackup): Backup | null {
  try {
    return readBackupJournal(newest)
  } catch {
    return null
  }
}
