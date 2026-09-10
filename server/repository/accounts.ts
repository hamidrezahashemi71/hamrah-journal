import {
  AccountSchema,
  UpdateAccountInputSchema,
  type Account,
  type UpdateAccountInput,
} from '../../shared/schemas/account.ts'
import type { Db } from '../db/connection.ts'
import { deleteMediaFiles } from '../media/storage.ts'

/**
 * All SQL for `accounts` lives here. If a query is needed in a route, a function is missing
 * from this file — that is the rule that replaces an ORM (ARCHITECTURE.md D-002).
 *
 * Rows are parsed back through `AccountSchema` on the way out. That is what catches a renamed
 * or dropped column: the integration suite goes red immediately, the same feedback a type
 * error would give, and it also proves the DDL and the shared schema still agree.
 *
 * Ids and timestamps arrive as arguments. This layer has no clock and no id generator, so its
 * tests are deterministic without a mock and the impurity stays at the edge.
 */

const COLUMNS =
  'id, name, account_type, broker, currency, opened_on, initial_balance_minor, created_at, updated_at'

export interface AccountChildCounts {
  cards: number
  images: number
}

export function createAccount(db: Db, account: Account): Account {
  const row = AccountSchema.parse(account)
  db.prepare(
    `INSERT INTO accounts (${COLUMNS})
     VALUES (@id, @name, @account_type, @broker, @currency, @opened_on,
             @initial_balance_minor, @created_at, @updated_at)`,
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

  db.prepare(
    `UPDATE accounts
        SET name = @name, account_type = @account_type, broker = @broker, currency = @currency,
            opened_on = @opened_on, initial_balance_minor = @initial_balance_minor,
            updated_at = @updated_at
      WHERE id = @id`,
  ).run(next)

  return next
}

/** What a delete confirmation must be able to state truthfully (SPEC.md §5). */
export function countAccountChildren(db: Db, id: string): AccountChildCounts {
  const counts: unknown = db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM cards WHERE account_id = @id) AS cards,
              (SELECT COUNT(*) FROM card_images i
                 JOIN cards c ON c.id = i.card_id
                WHERE c.account_id = @id) AS images`,
    )
    .get({ id })
  return counts as AccountChildCounts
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
