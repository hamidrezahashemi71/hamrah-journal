import { z } from 'zod'

import { planLinkRefusal, settlesLinkRefusal } from '../card-kinds/link.ts'
import { AccountSchema } from './account.ts'
import { AlertEventSchema } from './alert-event.ts'
import { AlertPushSchema } from './alert-push.ts'
import { clockMeasurementIssues } from './backup-clock.ts'
import { closureIssues } from './backup-closures.ts'
import { guardIssues, pyramidFactIssues } from './backup-guard.ts'
import { BrokerClockOffsetSchema } from './broker-clock-offset.ts'
import { CardSchema } from './card.ts'
import { CardImageSchema } from './card-image.ts'
import { definitionIssues } from '../definitions-before-0027.ts'
import { ConfirmationHistorySchema } from './instrument-history.ts'
import { InstrumentSchema } from './instrument.ts'
import { GuardSettingsRowSchema } from './guard-settings.ts'
import { PlanClosureSchema } from './plan-closure.ts'
import { IsoInstantSchema } from './primitives.ts'
import { DeletedTicketSchema } from './deleted-ticket.ts'
import { ProfitLockDaySchema, PyramidLegSchema } from './pyramid-facts.ts'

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
  /**
   * Duplicate ids, checked **here** rather than left to the primary key.
   *
   * SQLite would refuse them — but only at step 4, inside the transaction, by which point the
   * restore has already copied image files onto the disk. The rows roll back and the copies are
   * swept, so nothing is lost; what breaks is the promise this file's own header makes, that
   * nothing is touched until validation passes. And the person gets a raw
   * `SQLITE_CONSTRAINT_PRIMARYKEY` string rather than a sentence saying their backup is damaged.
   *
   * `data-integrity-reviewer` found this: the referential checks below were written and the
   * uniqueness ones were not, which made "validate everything first" true of three relationships
   * and false of three others.
   */
  for (const [table, rows] of [
    ['accounts', backup.accounts],
    ['cards', backup.cards],
    ['card_images', backup.card_images],
  ] as const) {
    const seen = new Set<string>()
    rows.forEach((row: { id: string }, index: number) => {
      if (seen.has(row.id)) {
        ctx.addIssue({
          code: 'custom',
          path: [table, index, 'id'],
          message: `${table} contains ${row.id} twice — this backup is damaged`,
        })
      }
      seen.add(row.id)
    })
  }

  /**
   * **The second uniqueness rule, added day 18 with `idx_cards_ticket`** (`data-integrity-reviewer`).
   *
   * Exactly the duplicate-id argument above, one index along: SQLite would refuse two live cards on one
   * `(account_id, kind, mt5_ticket)` — but at step 4, after the image files are on disk, as
   * `UNIQUE constraint failed: cards.account_id, cards.kind, cards.mt5_ticket`.
   *
   * **Live cards only**, because the index is partial on `deleted_at IS NULL`. A deleted card and a live
   * card on one ticket is a legal journal (D-229) and must restore — refusing it here is the exact
   * defect that made a valid backup unrestorable earlier the same day.
   */
  const heldTickets = new Map<string, string>()
  backup.cards.forEach((card, index) => {
    if (card.mt5_ticket === null || card.deleted_at !== null) return

    const key = `${card.account_id}/${card.kind}/${card.mt5_ticket}`
    const first = heldTickets.get(key)
    if (first !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'mt5_ticket'],
        message: `${card.mt5_ticket} is on two live ${card.kind} cards in one account (${first} and ${card.id}) — this backup is damaged`,
      })
    }
    heldTickets.set(key, card.id)
  })

  /** The same rule for `idx_accounts_mt5` (D-244, migration 0009): one journal account per broker login. */
  const boundLogins = new Map<number, string>()
  backup.accounts.forEach((account, index) => {
    if (account.mt5_account_number === null) return

    const first = boundLogins.get(account.mt5_account_number)
    if (first !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['accounts', index, 'mt5_account_number'],
        message: `MetaTrader account ${String(account.mt5_account_number)} is on two journal accounts (${first} and ${account.id}) — this backup is damaged`,
      })
    }
    boundLogins.set(account.mt5_account_number, account.id)
  })

  const accountIds = new Set(backup.accounts.map((account) => account.id))

  for (const issue of clockMeasurementIssues(backup.broker_clock_offsets ?? [], accountIds)) {
    ctx.addIssue({ code: 'custom', ...issue })
  }

  for (const issue of guardIssues(backup.account_guard_settings ?? [], backup.alert_events ?? [], accountIds, backup.alert_pushes ?? [])) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of pyramidFactIssues(backup.pyramid_legs ?? [], backup.profit_lock_days ?? [], accountIds, backup.deleted_card_tickets ?? [])) ctx.addIssue({ code: 'custom', ...issue })
  for (const issue of definitionIssues(backup.instruments, backup.instrument_confirmation_history ?? [], backup.cards, accountIds)) ctx.addIssue({ code: 'custom', ...issue })
  const cardIds = new Set(backup.cards.map((card) => card.id))
  for (const issue of closureIssues(backup.plan_closures ?? [], backup.cards)) ctx.addIssue({ code: 'custom', ...issue })

  backup.cards.forEach((card, index) => {
    if (!accountIds.has(card.account_id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'account_id'],
        message: `card ${card.id} belongs to account ${card.account_id}, which is not in this backup`,
      })
    }
  })

  /**
   * **The link from a trade to its plan**, judged by the same rule the repository applies (D-091).
   *
   * Added on 11c′ with the link itself. Without it a hand-damaged file whose trade points at a
   * missing plan, a note, or another account's plan would be refused at step 4 — after the files
   * were copied — as a raw constraint string, or as a `CardLinkRefused` mid-transaction. Same *when*
   * argument as the references above.
   */
  const cardsById = new Map(backup.cards.map((card) => [card.id, card]))
  backup.cards.forEach((card, index) => {
    if (card.from_plan_card_id === null) return
    const refusal = planLinkRefusal(card, cardsById.get(card.from_plan_card_id) ?? null)
    if (refusal !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'from_plan_card_id'],
        message: `card ${card.id}: ${refusal} — this backup is damaged`,
      })
    }
  })

  /** **The link from a result to the trade it settles** (0014), by the repository's rule for it, for the same reason. */
  backup.cards.forEach((card, index) => {
    if (card.settles_card_id === null) return
    const refusal = settlesLinkRefusal(card, cardsById.get(card.settles_card_id) ?? null)
    if (refusal !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['cards', index, 'settles_card_id'],
        message: `card ${card.id}: ${refusal} — this backup is damaged`,
      })
    }
  })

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
