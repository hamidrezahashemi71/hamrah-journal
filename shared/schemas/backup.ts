import { z } from 'zod'

import { AccountSchema } from './account.ts'
import { AiSourceSchema } from './ai-source.ts'
import { AlertEventSchema, AlertVoidSchema } from './alert-event.ts'
import { AlertPushSchema } from './alert-push.ts'
import { clockMeasurementIssues } from './backup-clock.ts'
import { closureIssues } from './backup-closures.ts'
import { scenarioIssues } from './backup-scenarios.ts'
import { uniquenessIssues } from './backup-unique.ts'
import { guardIssues, liveExtraIssues, pyramidFactIssues } from './backup-guard.ts'
import { BrokerClockOffsetSchema } from './broker-clock-offset.ts'
import { CardSchema } from './card.ts'
import { CardImageSchema } from './card-image.ts'
import { definitionIssues } from '../definitions-before-0027.ts'
import { ConfirmationHistorySchema } from './instrument-history.ts'
import { InstrumentSchema } from './instrument.ts'
import { GuardSettingsRowSchema } from './guard-settings.ts'
import { PlanClosureSchema } from './plan-closure.ts'
import { IsoInstantSchema } from './primitives.ts'
import { settingsIssues } from '../settings-before-0029.ts'
import { SetupSchema } from './setup.ts'
import { DeletedTicketSchema } from './deleted-ticket.ts'
import { ProfitLockDaySchema, PyramidLegSchema } from './pyramid-facts.ts'
import { levelMoveIssues, reviewIssues } from './backup-reviews.ts'
import { DAY_CALLS_BACKUP_SHAPE, dayCallIssues } from './backup-day-calls.ts'
import { DayReviewSchema, DayReviewSnapshotSchema } from './day-review.ts'
import { LevelMoveSchema } from './level-move.ts'
import { NewsIgnoreSchema } from './news-ignore.ts'
import { PriceAlertSchema } from './price-alert.ts'
import { AI_THREAD_BACKUP_SHAPE, aiThreadIssues } from './backup-ai-threads.ts'
import { SIGNALS_BACKUP_SHAPE, signalIssues } from './backup-signals.ts'
import { SIGA_ENGINE_BACKUP_SHAPE, sigaEngineIssues } from './backup-siga-engine.ts'
import { SIM4_BACKUP_SHAPE, sim4Issues } from './backup-sim4.ts'
import { SIGC_BACKUP_SHAPE, sigcIssues } from './backup-sigc.ts'
import { LESSON_BACKUP_SHAPE, lessonIssues } from './backup-lessons.ts'
import { BRK1_BACKUP_SHAPE, breakoutIssues } from './backup-brk1.ts'
import { SMB7B_BACKUP_SHAPE, contextAnswerIssues } from './backup-smb7b.ts'
import { HOUG1_BACKUP_SHAPE, entryTriggerIssues } from './backup-houg1.ts'
import { PREP1_BACKUP_SHAPE, prep1Issues } from './backup-prep1.ts'
import { SMB7C_BACKUP_SHAPE, smb7cIssues } from './backup-smb7c.ts'
import { SCAN_BACKUP_SHAPE, scanIssues } from './backup-scan.ts'
import { cardLinkIssues } from './backup-card-links.ts'
import { hygieneIssues } from './backup-hygiene.ts'
import { TAG_BACKUP_SHAPE, tagIssues } from './backup-tags.ts'
import { REVISION_BACKUP_SHAPE, revisionIssues } from './backup-revisions.ts'
import { EXECUTOR_BACKUP_SHAPE, executorIssues } from './backup-executor.ts'
import { JOURNAL_LIST_BACKUP_SHAPE, journalListIssues } from './backup-wait-tasks.ts'
import { ReminderSchema } from './reminder.ts'
import { TelegramMuteSchema, TelegramPrefsRowSchema, TelegramSkipSchema } from './telegram-prefs.ts'
import { TelegramSendSchema } from './telegram-send.ts'

/**
 * The backup file: `journal.json`, the whole journal as rows.
 *
 * **Rows, and nothing derived.** No balances, no month summaries, no day counts — every one of
 * those is computed from the rows on demand (D-003), so writing them here would be inventing a
 * second copy of a number the app deliberately never stores. A backup that carried a balance
 * would also be the one place that number could be *wrong*.
 *
 * Image **metadata** lives here; the image bytes do not. JSON cannot hold them, so a backup is a
 * folder — this file beside a `media/` subtree carrying every file these rows point at. That is
 * not a convenience: a restore that put back rows pointing at files nobody copied would look
 * exactly like a restore that worked, and ARCHITECTURE.md §5's rule that a row must never point
 * at a file that does not exist applies on the way back in as much as on the way out.
 */

/**
 * Bumped only when an old file can no longer be read by the current code.
 *
 * It is a `literal`, so a future format is *refused* rather than half-understood. That is the
 * right direction for a restore: reading six of a stranger's eight fields and silently dropping
 * two is how a backup quietly becomes a data-loss event.
 */
export const BACKUP_FORMAT_VERSION = 1

/**
 * **What took the backup** (14d). The picker says "automatic" or "manual" beside each one, and the panel says
 * when the last automatic one ran — neither is answerable from a timestamp.
 *
 * Optional, so `format_version` stays 1 by the rule above: every file written before 14d still reads, and a
 * file with no trigger was taken by the button, because nothing else took one then. In the file rather than
 * in the folder name: a suffix would sort `backup-…Z-daily` after a `backup-…Z` taken later in the same
 * second, and the name is the sort key.
 */
export const BackupTriggerSchema = z.enum(['manual', 'daily', 'pre-restore'])
export type BackupTrigger = z.infer<typeof BackupTriggerSchema>

const BackupShapeSchema = z.strictObject({
  format_version: z.literal(BACKUP_FORMAT_VERSION),
  /** When the backup was taken — the instant, with its offset, exactly as a row carries one. */
  created_at: IsoInstantSchema,
  trigger: BackupTriggerSchema.optional(),
  accounts: z.array(AccountSchema),
  cards: z.array(CardSchema),
  card_images: z.array(CardImageSchema),
  /**
   * **The broker clock's history** (0015, day 23B-3; D-347). Optional, so `format_version` stays 1 and every file written
   * before it still reads. In the backup because a restore replaces the accounts, and the table cascades with them: left
   * out, one restore would erase the measurements that place every deal before a clock change (`data-integrity-reviewer`,
   * SEVERE). Restore also keeps the measurements already in the journal (`restore.ts`) — a fact about the broker is not
   * something an older backup may take away.
   */
  broker_clock_offsets: z.array(BrokerClockOffsetSchema).optional(),
  /** **Closed plans** (day 23B-5, D-359): optional for the same reason. Left out, a restore would reopen every one. */
  plan_closures: z.array(PlanClosureSchema).optional(),
  /** **The live guard's thresholds and fired alerts** (0018, 5L-A): optional likewise. Both cascade with the account. */
  account_guard_settings: z.array(GuardSettingsRowSchema).optional(),
  alert_events: z.array(AlertEventSchema).optional(),
  alert_pushes: z.array(AlertPushSchema).optional(), // 0019 (5L-A-2): what became of each alert's phone push
  alert_voids: z.array(AlertVoidSchema).optional(), // 0072 (D-1008): the alerts proven wrong, kept and never counted
  /** **What the guard kept of pyramids and lock days** (0021, 5L-B2): optional likewise, and cascading with the account. */
  pyramid_legs: z.array(PyramidLegSchema).optional(),
  profit_lock_days: z.array(ProfitLockDaySchema).optional(),
  deleted_card_tickets: z.array(DeletedTicketSchema).optional(), // 0022 (5L-B): the tickets of the cards he destroyed
  /**
   * **Each account's own definitions, and the confirmations a fill replaced** (0027; D-261's gate). Optional likewise —
   * and a file with no `instruments` is from before 0027: a restore gives its accounts `definitions-before-0027.ts`'s.
   */
  instruments: z.array(InstrumentSchema).optional(),
  instrument_confirmation_history: z.array(ConfirmationHistorySchema).optional(),
  /**
   * **The setups he defined, each with its checklist, and the AIs a card may name** (0029, SET-1). Optional likewise.
   * A file with no `setups` is from before 0029: its cards name only the two setups every journal then had, and a
   * restore leaves the journal's own lists standing (`settings-before-0029.ts`, `restore-accounts.ts`).
   */
  setups: z.array(SetupSchema).optional(),
  ai_sources: z.array(AiSourceSchema).optional(),
  /**
   * **His daily reviews and their frozen snapshots** (0031, DAY-REVIEW-1). Optional likewise, and cascading with the
   * account. A file with neither is from before 0031: a restore replaces the journal with what the file holds, so the
   * journal's own reviews go with it (owner's ruling, 2026-10-13) — the pre-restore snapshot keeps them.
   */
  day_reviews: z.array(DayReviewSchema).optional(),
  day_review_snapshots: z.array(DayReviewSnapshotSchema).optional(),
  /**
   * **His price alerts, the releases he set aside, and what reached Telegram** (0032, 5L-D). Optional likewise, and
   * cascading with the account. A file from before 0032 holds none, and the journal is replaced as it was. The
   * Telegram token is not here, nor anywhere in the journal: it lives in `data/secrets/` alone (D-553).
   */
  price_alerts: z.array(PriceAlertSchema).optional(),
  news_ignores: z.array(NewsIgnoreSchema).optional(),
  telegram_sends: z.array(TelegramSendSchema).optional(),
  ...DAY_CALLS_BACKUP_SHAPE, // his day-context calls (0033) and his moods (0038) — `backup-day-calls.ts`
  /**
   * **Every stop and target move of a position** (0034, STOP-HIST-1): optional likewise, and cascading with the
   * account. In the order they were written. A file from before 0034 holds none, and the journal is replaced as it was.
   */
  position_level_moves: z.array(LevelMoveSchema).optional(),
  /**
   * **His #note reminders, and what kept an alert from Telegram** (0035, FIELD-1C): optional likewise. Reminders cascade
   * with their cards, skips with their alerts, mutes with their accounts. `telegram_prefs` is the journal's one row, or
   * none when he never saved one: a file that holds the key replaces his settings; a file from before 0035 leaves
   * them standing, as a file from before 0029 leaves his setups (D-584). The bot token is still in none of them.
   */
  reminders: z.array(ReminderSchema).optional(),
  telegram_skips: z.array(TelegramSkipSchema).optional(),
  telegram_prefs: z.array(TelegramPrefsRowSchema).optional(),
  telegram_mutes_today: z.array(TelegramMuteSchema).optional(),
  ...TAG_BACKUP_SHAPE, // his tags and the cards that carry them (0036, FIELD-1D) — `backup-tags.ts`
  ...REVISION_BACKUP_SHAPE, // every card's edit history (0037, FIELD-1E) — `backup-revisions.ts`
  ...JOURNAL_LIST_BACKUP_SHAPE, ...EXECUTOR_BACKUP_SHAPE, // session notes (0039), the waiting list (0047); the executor's ledger and the sweeps (0044)
  ...AI_THREAD_BACKUP_SHAPE, // «گفت‌وگو»'s days (0048) — `backup-ai-threads.ts`; never the key
  ...SIGNALS_BACKUP_SHAPE, // SIG-A's shadow signals and 09:30 proposals (0052) — `backup-signals.ts`
  ...SIGA_ENGINE_BACKUP_SHAPE, // what plans' rules met, and the blind quality labels (0053) — `backup-siga-engine.ts`
  ...BRK1_BACKUP_SHAPE, // each #plan's and #trade's breakout snapshot (0054) — `backup-brk1.ts`
  ...SIM4_BACKUP_SHAPE, // the simulator's mechanical player: its twins and its plays (0055) — `backup-sim4.ts`
  ...SIGC_BACKUP_SHAPE, // SIG-C's weekly runs and the taken signals' reconciliations (0056) — `backup-sigc.ts`
  ...LESSON_BACKUP_SHAPE, // the lesson library and its log of showings (0059, MENTOR-1A) — `backup-lessons.ts`
  ...SMB7B_BACKUP_SHAPE, ...HOUG1_BACKUP_SHAPE, // each #trade's five context answers (0060, SMB7-B), what brought him in (0076, HOUG-1) — `backup-smb7b.ts`, `backup-houg1.ts`
  ...PREP1_BACKUP_SHAPE, // the indicator's 09:30 prep: its runs and their levels (0061, PREP-1) — `backup-prep1.ts`
  ...SMB7C_BACKUP_SHAPE, ...SCAN_BACKUP_SHAPE, // the day's routine rows (0062, SMB7-C), each account's market-snapshot switch (0093, SCAN-1) — `backup-smb7c.ts`, `backup-scan.ts`
})

/**
 * The shape, plus the three references that hold the journal together.
 *
 * SQLite would catch every one of these itself — the foreign keys are real and `PRAGMA
 * foreign_keys` is on for every connection (D-…, `openDb`) — so why check here as well?
 *
 * Because of *when*. The restore copies image files into the media root **before** it opens the
 * transaction that inserts the rows, because a row must never point at a file that is not there
 * yet. If the first thing to notice a dangling `card_id` is the INSERT, the rows roll back and
 * the copied files do not: the journal is intact but the disk has gained litter, and the person
 * gets a `SQLITE_CONSTRAINT` string instead of a sentence. Refusing the file before anything is
 * touched is the difference between "that backup is damaged" and "something went wrong".
 */
export const BackupSchema = BackupShapeSchema.superRefine((backup, ctx) => {
  for (const issue of uniquenessIssues(backup)) ctx.addIssue({ code: 'custom', ...issue })

  const accountIds = new Set(backup.accounts.map((account) => account.id))

  for (const issue of [...clockMeasurementIssues(backup.broker_clock_offsets ?? [], accountIds), ...scanIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card])))]) ctx.addIssue({ code: 'custom', ...issue }) // 0015, 0093, 0098

  for (const issue of guardIssues(backup.account_guard_settings ?? [], backup.alert_events ?? [], accountIds, backup.alert_pushes ?? [], backup.alert_voids ?? [])) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of pyramidFactIssues(backup.pyramid_legs ?? [], backup.profit_lock_days ?? [], accountIds, backup.deleted_card_tickets ?? [])) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of definitionIssues(backup.instruments, backup.instrument_confirmation_history ?? [], backup.cards, accountIds)) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of settingsIssues(backup.setups, backup.ai_sources, backup.cards)) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of reviewIssues(backup.day_reviews ?? [], backup.day_review_snapshots ?? [], accountIds)) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of dayCallIssues(backup, accountIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0033, 0038
  for (const issue of levelMoveIssues(backup.position_level_moves ?? [], accountIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0034
  const cardIds = new Set(backup.cards.map((card) => card.id))
  for (const issue of liveExtraIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0032
  const alertIds = new Set((backup.alert_events ?? []).map((alert) => alert.id))
  for (const issue of hygieneIssues(backup, accountIds, cardIds, alertIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0035
  for (const issue of tagIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0036
  for (const issue of revisionIssues(backup.card_revisions ?? [], new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0037, 0092
  for (const issue of journalListIssues(backup, accountIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0039, 0047
  for (const issue of aiThreadIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0048
  for (const issue of signalIssues(backup, accountIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0052
  for (const issue of sigaEngineIssues(backup, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0053
  for (const issue of breakoutIssues(backup, new Map(backup.cards.map((card) => [card.id, card])))) ctx.addIssue({ code: 'custom', ...issue }) // 0054
  for (const issue of sim4Issues(backup, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0055
  for (const issue of sigcIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card.account_id])))) ctx.addIssue({ code: 'custom', ...issue }) // 0056
  for (const issue of lessonIssues(backup, accountIds, cardIds)) ctx.addIssue({ code: 'custom', ...issue }) // 0059
  for (const issue of [...contextAnswerIssues(backup, new Map(backup.cards.map((card) => [card.id, card]))), ...entryTriggerIssues(backup, new Map(backup.cards.map((card) => [card.id, card])))]) ctx.addIssue({ code: 'custom', ...issue }) // 0060, 0076
  const cardAccounts = new Map(backup.cards.map((card) => [card.id, card.account_id]))
  for (const issue of [...prep1Issues(backup, accountIds, cardAccounts), ...smb7cIssues(backup, accountIds, cardAccounts)]) ctx.addIssue({ code: 'custom', ...issue }) // 0061, 0062
  for (const issue of executorIssues(backup, accountIds, new Map(backup.cards.map((card) => [card.id, card])))) ctx.addIssue({ code: 'custom', ...issue }) // 0044, 0078
  for (const issue of closureIssues(backup.plan_closures ?? [], backup.cards)) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of scenarioIssues(backup.cards)) ctx.addIssue({ code: 'custom', ...issue }) // a plan's analysis and its group (0030)

  backup.cards.forEach((card, index) => {
    if (!accountIds.has(card.account_id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'account_id'],
        message: `card ${card.id} belongs to account ${card.account_id}, which is not in this backup`,
      })
    }
  })

  for (const issue of cardLinkIssues(backup.cards, backup.card_revisions ?? [])) ctx.addIssue({ code: 'custom', ...issue }) // a trade's plan, a result's trade — `backup-card-links.ts`

  backup.card_images.forEach((image, index) => {
    if (!cardIds.has(image.card_id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['card_images', index, 'card_id'],
        message: `image ${image.id} belongs to card ${image.card_id}, which is not in this backup`,
      })
    }
  })
})

export type Backup = z.infer<typeof BackupSchema>

// Every media path a set of image rows points at — beside this file since 5L-B2 (`backup-media.ts`).
export { mediaPathsOf } from './backup-media.ts'
