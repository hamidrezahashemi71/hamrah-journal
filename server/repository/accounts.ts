import {
  AccountSchema,
  UpdateAccountInputSchema,
  type Account,
  type UpdateAccountInput,
} from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles } from '../media/storage.ts'
import { WriteRefused } from './refusals.ts'

/**
 * All SQL for `accounts` lives here. If a query is needed in a route, a function is missing
 * from this file — that is the rule that replaces an ORM (ARCHITECTURE.md D-002).
 *
 * Rows are parsed back through `AccountSchema` on the way out, which proves the DDL and the shared
 * schema still agree about the columns this file names.
 *
 * **What that does NOT catch, corrected on day 18 after it happened** (`CLAIMS_AUDIT.md`): a column
 * left out of `COLUMNS` altogether. Parsing cannot notice a key that never arrives, because
 * `AccountSchema` **defaults** every nullable column added by a later migration (D-086, so an older
 * backup still restores). So a column this file forgets reads back as `null` — its own empty value —
 * and every round-trip test written with `makeAccount()` passes. `mt5_account_number` reached the DDL
 * and the schema on day 18 and missed all three statements here; nothing went red.
 *
 * What actually guards it is a test that gives the column **a value only the round trip could
 * produce** and reads it back through `getAccount` — one per such column, in
 * `accounts.integration.test.ts`. The `SET` clause needs its own, for the same reason one level along:
 * `updateAccount` returns the row it validated, not the row the table holds.
 *
 * Ids and timestamps arrive as arguments. This layer has no clock and no id generator, so its
 * tests are deterministic without a mock and the impurity stays at the edge.
 */

const COLUMNS =
  'id, name, account_type, broker, currency, opened_on, initial_balance_minor, ' +
  'risk_pct_max_bp, rr_min_hundredths, daily_loss_max_bp, mt5_account_number, archived_at, created_at, updated_at'

export interface AccountChildCounts { cards: number; images: number; reviews: number; price_alerts: number; contexts: number; reminders: number }

/**
 * **Another journal account is already this broker account** (D-244, migration 0009).
 *
 * The guarantee is `idx_accounts_mt5`; this is the sentence, and it names the account that already
 * holds the login — which the index cannot, and which is the only thing that tells him which of the two
 * to unbind. Same rule as the ticket refusals: say which values collide and what to do about it.
 */
export class AccountBindingTaken extends WriteRefused {
  override name = 'AccountBindingTaken'
}

/** The account already bound to this login, or null. */
export function accountBoundTo(db: Db, mt5AccountNumber: number): Account | null {
  const row: unknown = db
    .prepare(`SELECT ${COLUMNS} FROM accounts WHERE mt5_account_number = ?`)
    .get(mt5AccountNumber)
  return row === undefined ? null : AccountSchema.parse(row)
}

/**
 * D-244's model is one journal account per broker account. Checked on **both** write paths, because the
 * binding is reachable from two — the account form and the day sync's one-time question — and a rule held on
 * one of them is a property of who calls (D-087).
 */
function assertBindingFree(db: Db, row: Account): void {
  if (row.mt5_account_number === null) return

  const held = accountBoundTo(db, row.mt5_account_number)
  if (held === null || held.id === row.id) return

  /**
   * An archived account keeps its login (so putting it back never collides) — and is on no list, so the sentence says
   * where to find it (`data-integrity-reviewer`, UX-1, D-366).
   */
  const where =
    held.archived_at === null
      ? 'clear it there first'
      : 'that account is archived — put it back on the accounts list from Archived accounts, clear it there, and archive it again'
  throw new AccountBindingTaken(
    `MetaTrader account ${String(row.mt5_account_number)} is already linked to "${held.name}"; ${where}`,
  )
}

export function createAccount(db: Db, account: Account): Account {
  const row = AccountSchema.parse(account)
  assertBindingFree(db, row)
  db.prepare(
    `INSERT INTO accounts (${COLUMNS})
     VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
             @initial_balance_minor, @risk_pct_max_bp, @rr_min_hundredths, @daily_loss_max_bp,
             @mt5_account_number, @archived_at, @created_at, @updated_at)`,
  ).run(row)
  return row
}

export function getAccount(db: Db, id: string): Account | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM accounts WHERE id = ?`).get(id)
  return row === undefined ? null : AccountSchema.parse(row)
}

export function listAccounts(db: Db): Account[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM accounts ORDER BY created_at, id`).all()
  return rows.map((row) => AccountSchema.parse(row))
}

/**
 * Read, merge, validate the whole row, then write. Validating the merged result rather than
 * the patch means a partial update can never assemble a row the schema would reject.
 */
export function updateAccount(
  db: Db,
  id: string,
  patch: UpdateAccountInput,
  updatedAt: string,
): Account | null {
  const current = getAccount(db, id)
  if (current === null) return null

  const next = AccountSchema.parse({
    ...current,
    ...UpdateAccountInputSchema.parse(patch),
    updated_at: updatedAt,
  })

  assertBindingFree(db, next)

  db.prepare(
    `UPDATE accounts
        SET name = @name, account_type = @account_type, broker = @broker, currency = @currency,
            opened_on = @opened_on, initial_balance_minor = @initial_balance_minor,
            risk_pct_max_bp = @risk_pct_max_bp, rr_min_hundredths = @rr_min_hundredths,
            daily_loss_max_bp = @daily_loss_max_bp,
            mt5_account_number = @mt5_account_number,
            updated_at = @updated_at
      WHERE id = @id`,
  ).run(next)

  return next
}

/**
 * **Archive an account, or put it back on the list** (UX-1 item 4, migration 0016, D-366) — `archivedAt` null is the
 * way back. This column and nothing else: no card, image, backup or binding moves, and `updated_at` is left alone, since
 * archiving is not an edit of the account (as restoring a card is not, D-218). Null when there is no such account.
 * Archiving one already archived keeps its first instant — the date he put it away is the one worth showing.
 */
export function setAccountArchived(db: Db, id: string, archivedAt: string | null): Account | null {
  const sql =
    archivedAt === null
      ? 'UPDATE accounts SET archived_at = NULL WHERE id = @id'
      : 'UPDATE accounts SET archived_at = COALESCE(archived_at, @archivedAt) WHERE id = @id'
  const info = db.prepare(sql).run(archivedAt === null ? { id } : { id, archivedAt })
  return info.changes === 0 ? null : getAccount(db, id)
}

/**
 * What a delete confirmation must be able to state truthfully (SPEC.md §5).
 *
 * **Not counted, on purpose** (D-351; D-390 for 0018's two): the clock's measurements, a plan's closure, the live guard's
 * thresholds and its fired alerts go with the account by cascade too — and, since 0027, its instrument definitions and their
 * history (D-491, D-494), and since 0034 the recorder's stop and target moves (STOP-HIST-1, D-571). None is something he wrote: each is a reading of the broker, part of a card already counted,
 * or a setting of the account itself. Rule 6 counts what he would lose of his own — so his daily reviews are counted (0031),
 * his price alerts (0032) and the days he gave a context (0033), counted in days — a day changed twice is one day (§63 Q4) — never the releases he set aside («نادیده»), a calendar mark.
 * Since 0035 the reminders on his notes, done ones too (FIELD-1C) — never a Telegram skip or a day's mute: the guard's doing.
 */
export function countAccountChildren(db: Db, id: string): AccountChildCounts {
  const counts: unknown = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards WHERE account_id = @id) AS cards,
              (SELECT COUNT(*) FROM card_images i JOIN cards c ON c.id = i.card_id WHERE c.account_id = @id) AS images,
              (SELECT COUNT(*) FROM day_reviews WHERE account_id = @id) AS reviews,
              (SELECT COUNT(*) FROM price_alerts WHERE account_id = @id) AS price_alerts,
              (SELECT COUNT(DISTINCT day) FROM day_contexts WHERE account_id = @id) AS contexts,
              (SELECT COUNT(*) FROM reminders r JOIN cards c ON c.id = r.card_id WHERE c.account_id = @id) AS reminders`,
    )
    .get({ id })
  return counts as AccountChildCounts
}

/** What the whole journal holds, for a restore confirmation to state before it replaces it. */
export interface JournalCounts {
  accounts: number
  cards: number
  images: number
}

export function countJournal(db: Db): JournalCounts {
  const counts: unknown = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM accounts)    AS accounts,
              (SELECT COUNT(*) FROM cards)       AS cards,
              (SELECT COUNT(*) FROM card_images) AS images`,
    )
    .get()
  return counts as JournalCounts
}

/**
 * Empty the journal: every account, and by cascade every card and image row.
 *
 * **This one deliberately does not touch the disk**, unlike `deleteAccount` below, and the
 * asymmetry is the point. Its only caller is a restore, and during a restore the files to unlink
 * are *not* the files whose rows were removed: restoring a backup of the current state removes
 * rows pointing at files the restore is about to put back, and deleting those would leave the
 * journal pointing at nothing. The caller computes `old − new` and sweeps. A convenience
 * `mediaRoot` parameter here would be a loaded gun with the safety off.
 *
 * No transaction either — the caller wraps this together with the inserts that replace them, so
 * a failed restore leaves the journal it started with rather than an empty one.
 *
 * **Called only from `server/backup/restore.ts`.** If a second caller ever appears, the question
 * it has to answer first is what happens to the files — and the honest answer for anything that
 * is not a restore is probably `deleteAccount` in a loop, which sweeps as it goes. Reviewed and
 * confirmed harmless in the one direction it can fail: skipping the sweep leaves orphaned
 * *files*, never a row pointing at a missing one, which is the direction ARCHITECTURE.md §5 says
 * is sweepable rather than user-visible.
 */
export function deleteAllAccounts(db: Db): number {
  return db.prepare('DELETE FROM accounts').run().changes
}

/**
 * Delete an account and everything beneath it — rows by cascade, files by hand.
 *
 * SQLite cascades the rows but knows nothing about the disk, so the paths are read *before*
 * the delete and unlinked *after* it commits. Returns the counts that were removed so the
 * caller can report what actually happened.
 */
export function deleteAccount(db: Db, mediaRoot: string, id: string): AccountChildCounts | null {
  const remove = db.transaction((accountId: string) => {
    const paths = db
      .prepare(
        `SELECT i.file_path, i.thumb_path
           FROM card_images i
           JOIN cards c ON c.id = i.card_id
          WHERE c.account_id = ?`,
      )
      .all(accountId) as { file_path: string; thumb_path: string | null }[]

    const counts = countAccountChildren(db, accountId)
    const info = db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)

    return { paths, counts, existed: info.changes > 0 }
  })

  const { paths, counts, existed } = remove(id)
  if (!existed) return null

  deleteMediaFiles(mediaRoot, paths.flatMap((row) => [row.file_path, row.thumb_path]))
  return counts
}
