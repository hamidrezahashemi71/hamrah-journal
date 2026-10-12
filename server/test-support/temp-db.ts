import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { DEFINITIONS_BEFORE_0027 } from '../../shared/definitions-before-0027.ts'
import { openDb, type Db } from '../db/connection.ts'
import { migrate, MIGRATIONS_DIR } from '../db/migrate.ts'

export interface TempDb {
  db: Db
  /** A real directory. Integration tests write real files into it and count them after. */
  mediaRoot: string
  /**
   * The temp equivalent of `DATA_ROOT`, with `media/` and `backups/` under it exactly as
   * production has them. Kept here rather than recomputed in each test so that a change to the
   * data layout is made in one place, and so `/api/health` can be asserted against a real value.
   */
  dataRoot: string
  backupsRoot: string
  dbFile: string
  cleanup: () => void
}

/**
 * A real SQLite file and a real media directory, thrown away afterwards.
 *
 * Integration tests run against these rather than a mock, because the things worth testing
 * here — cascades, CHECK constraints, orphaned files — are precisely the behaviours a mock
 * would have to fake, and would therefore never catch.
 */
export function makeTempDb(definitions: 'as-before-0027' | 'none' = 'as-before-0027'): TempDb {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-test-'))
  const dbFile = path.join(root, 'test.db')
  const mediaRoot = path.join(root, 'media')
  fs.mkdirSync(mediaRoot, { recursive: true })

  const db = openDb(dbFile)
  migrate(db)
  if (definitions === 'as-before-0027') defineForEveryNewAccount(db)

  return {
    db,
    mediaRoot,
    dataRoot: root,
    backupsRoot: path.join(root, 'backups'),
    dbFile,
    cleanup: () => {
      db.close()
      fs.rmSync(root, { recursive: true, force: true })
    },
  }
}

/**
 * **Every account a test creates takes the two definitions every journal held before migration 0027** — XAUUSD at two
 * decimals and US30 at one, as `shared/definitions-before-0027.ts` records them.
 *
 * Since 0027 a definition is one account's, written once from that account's own terminal, and a new account has
 * none: a card naming a symbol on it is refused by the foreign key. Nearly every test here creates an account and
 * then writes a priced card, about something else entirely — so the fixture database gives each new account what
 * every account had when those tests were written, by a trigger, rather than three hundred call sites each learning
 * to define an instrument first.
 *
 * **A trigger in the TEST database only.** No migration creates it and the server has no path that does, so a real
 * journal's new account starts with nothing, which is the behaviour `makeTempDb('none')` exists to test. It is
 * `INSERT OR IGNORE`, so a test that defines its own XAUUSD first keeps its own.
 */
export function defineForEveryNewAccount(db: Db): void {
  const rows = DEFINITIONS_BEFORE_0027.map(
    (row) => `(NEW.id, '${row.symbol}', ${String(row.price_scale)}, ${String(row.value_per_unit_minor)}, ${String(row.lot_step)}, ${String(row.min_lot)}, 'SEEDED', NEW.created_at, NEW.created_at)`,
  )
  db.exec(
    `CREATE TRIGGER IF NOT EXISTS test_account_takes_the_definitions_before_0027 AFTER INSERT ON accounts
     BEGIN
       INSERT OR IGNORE INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
       VALUES ${rows.join(', ')};
     END`,
  )
}

/**
 * Every migration on disk, in apply order — what `schema_migrations` should contain after a run.
 *
 * Read from the directory rather than written out, and that is a deliberate distinction from the
 * table and index assertions in `migrate.integration.test.ts`, which stay hardcoded and exact.
 * Those two assert what the migrations *produced*, and hardcoding is what catches a forgotten
 * index recreation on the next table rebuild. These assert that the runner recorded every file
 * exactly once and re-applies nothing — a statement about the runner, not about any migration, so
 * a fixed list would only mean editing this file every time another migration is added, which is
 * how an assertion stops being read.
 */
export function migrationVersions(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort()
}

/** Every file under a directory, as paths relative to it. Used to prove there are no orphans. */
export function listFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort()
}
