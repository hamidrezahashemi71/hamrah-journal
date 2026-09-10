import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Db } from './connection.ts'

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url))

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
 */
export function migrate(db: Db, dir: string = MIGRATIONS_DIR): string[] {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL
     )`,
  )

  const applied = new Set(
    db
      .prepare('SELECT version FROM schema_migrations')
      .all()
      .map((row) => (row as { version: string }).version),
  )

  const pending = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .filter((file) => !applied.has(file))

  const record = db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')

  for (const file of pending) {
    const sql = fs.readFileSync(path.join(dir, file), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      record.run(file, new Date().toISOString())
    })()
  }

  return pending
}
