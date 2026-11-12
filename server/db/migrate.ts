import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Db } from './connection.ts'
import { aheadMessage, MigrationRefused, newerThanCode, planMigration, refusalMessage } from './migrate-policy.ts'
import { POST_STEPS } from './post-steps.ts'

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url))

/**
 * Called once with the versions about to be applied, **before the first one runs** — the only moment at
 * which a copy of the database is still a copy of the state before them (D-261).
 *
 * **A throw here refuses the whole run.** That is the point rather than a side effect: if the image
 * cannot be taken, the right outcome is an unmigrated journal and a server that says why, not a schema
 * change with nothing to go back to. It is deliberately not called when nothing is pending, so an
 * ordinary restart copies nothing.
 */
export type BeforeApply = (pending: readonly string[]) => void

export interface MigrateOptions {
  readonly beforeApply?: BeforeApply
  /**
   * **True only from `pnpm db:migrate`.**
   *
   * It defaults to `false`, and that default is the fix: a caller added later is guarded without
   * anyone remembering to guard it, and has to say out loud that a person asked. See
   * `migrate-policy.ts` for what happened when nothing asked this question at all.
   */
  readonly deliberate?: boolean
}

/**
 * Apply every migration that has not run yet, in filename order, and record it.
 *
 * No migration framework: plain numbered .sql files and one table. Three rules make that
 * safe — migrations are append-only (never edit one that has run), each runs inside a
 * transaction so a failure leaves nothing half-applied, and the numeric prefix is
 * zero-padded so the lexicographic sort is the intended apply order.
 *
 * Returns the versions applied by *this* call, so a caller (and the test that re-runs it)
 * can tell an initial migration from a no-op.
 *
 * ## Why foreign keys are turned off around the run
 *
 * SQLite cannot `ALTER` a CHECK constraint, so widening `kind IN (…)` for a new card kind —
 * ARCHITECTURE.md §3's recipe, step 3 — means the documented table rebuild, which ends in
 * `DROP TABLE cards`. Put together with two facts already true of this codebase, that silently
 * destroys data:
 *
 *   1. `openDb` sets `PRAGMA foreign_keys = ON` on **every** connection, so the cascades are real.
 *   2. `DROP TABLE` with foreign keys on performs an implicit `DELETE FROM` first, which fires
 *      `card_images.card_id … ON DELETE CASCADE`. Every image row is deleted while the files stay
 *      on disk, in a migration that reports success.
 *
 * And the obvious defence is inert: **`PRAGMA foreign_keys` is a no-op inside a transaction.** A
 * migration that opened with `PRAGMA foreign_keys = OFF` would look like it had worked, and the
 * pragma would have done nothing at all. So the protection cannot live in the `.sql` file; it has
 * to live here, outside the `BEGIN`.
 *
 * This is SQLite's own documented procedure, and the shape matters:
 *
 *     PRAGMA foreign_keys = OFF      outside, before BEGIN — and asserted to have taken effect
 *       BEGIN
 *         …the migration's SQL…
 *         PRAGMA foreign_key_check   inside — throws on any row, so the transaction unwinds
 *       COMMIT
 *     PRAGMA foreign_keys = <before> in a finally, so a throw cannot leave enforcement off
 *
 * `foreign_key_check` is **not optional**. Turning enforcement off means a migration can now
 * create orphans freely and SQLite will not object; that check is the only thing that catches one
 * while a rollback is still possible. Without it this would have bought a worse failure than the
 * one it prevents.
 */
export function migrate(db: Db, dir: string = MIGRATIONS_DIR, options: MigrateOptions = {}): string[] {
  // A no-op on any database that has been migrated before, which is every database that can reach the
  // `refuse` branch below — so the refusal's claim that nothing was written is exact, not approximate.
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL
     )`,
  )

  const applied = db
    .prepare('SELECT version FROM schema_migrations')
    .all()
    .map((row) => (row as { version: string }).version)
  const already = new Set(applied)

  const files = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
  const pending = files.filter((file) => !already.has(file))
  // The journal's versions newer than this checkout's newest file: the code is older than the journal (DEPLOY-1, D-970).
  const unknown = newerThanCode(applied, files)

  /**
   * **Whether this is a database being created or a journal being upgraded** (`migrate-policy.ts`).
   *
   * Nothing to do, so nothing is touched — a no-op migrate must not toggle a connection-wide pragma on
   * its way through. And an existing journal is never upgraded by a start of any kind: the throw below
   * happens before `beforeApply`, before the pragma, and before any transaction is opened.
   */
  const plan = planMigration({ applied, pending, unknown, deliberate: options.deliberate ?? false })

  if (plan.action === 'ahead') throw new MigrationRefused(aheadMessage({ unknown, dbFile: db.name, migrationsDir: dir }))
  if (plan.action === 'none') return pending
  if (plan.action === 'refuse') throw new MigrationRefused(refusalMessage({ pending, dbFile: db.name }))

  // Before anything is applied, and before the foreign keys are suspended: the image has to be a copy of
  // the state a reader would have seen a moment ago, and a throw here must leave the connection untouched.
  options.beforeApply?.(pending)

  const record = db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
  const restore = suspendForeignKeys(db)

  try {
    for (const file of pending) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8')
      db.transaction(() => {
        db.exec(sql)
        POST_STEPS[file]?.(db) // what SQL cannot say, in the same transaction (`post-steps.ts`)
        assertNoForeignKeyViolations(db, file)
        record.run(file, new Date().toISOString())
      })()
    }
  } finally {
    restore()
  }

  return pending
}

/**
 * Turn enforcement off for the duration of the run, and hand back the undo.
 *
 * **The assertion is the point.** This is exactly the seam ARCHITECTURE.md §7 is about: if the
 * pragma silently failed to take effect — because it was issued inside a transaction, say — every
 * migration would still apply, every test would still pass, and the first `DROP TABLE` would take
 * the screenshots with it. So it is read back rather than assumed.
 *
 * The previous value is captured rather than assumed to be ON, because a caller is entitled to
 * hand us whatever connection it has; restoring a state we invented would be its own surprise.
 */
function suspendForeignKeys(db: Db): () => void {
  const previous = db.pragma('foreign_keys', { simple: true })
  db.pragma('foreign_keys = OFF')

  if (db.pragma('foreign_keys', { simple: true }) !== 0) {
    throw new Error(
      'migrate: PRAGMA foreign_keys = OFF did not take effect — refusing to run migrations, ' +
        'because a table rebuild would cascade-delete rows (see the note above this function)',
    )
  }

  return () => {
    db.pragma(previous === 1 ? 'foreign_keys = ON' : 'foreign_keys = OFF')
  }
}

/**
 * Refuse a migration that left a row pointing at nothing.
 *
 * Runs **inside** the transaction, so throwing here unwinds the whole migration and nothing is
 * applied — the only moment an orphan is still undoable. `foreign_key_check` with no argument
 * covers every table, which is what we want: a rebuild can break a reference in a table it never
 * mentions.
 */
function assertNoForeignKeyViolations(db: Db, file: string): void {
  const violations = db.pragma('foreign_key_check') as { table: string; rowid: number }[]
  if (violations.length === 0) return

  const where = [...new Set(violations.map((row) => row.table))].sort().join(', ')
  throw new Error(
    `migrate: ${file} would leave ${String(violations.length)} foreign key violation(s) in ${where} — rolled back`,
  )
}
