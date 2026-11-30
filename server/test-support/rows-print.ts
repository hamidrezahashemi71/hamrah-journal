import { createHash } from 'node:crypto'

import type { Db } from '../db/connection.ts'

/**
 * **Every row of every table of a journal, as one digest** — what `e2e/sim-one-window.spec.ts` holds his journal to before and
 * after the simulator ran («his journal untouched»). Every table in one read: a write between two tables is never half-seen.
 *
 * A table's rows are read in the order they were written (`rowid`), so a row rewritten in its place, moved or replaced is seen
 * — **and a table with no rowid in its own key's order** (`executor_settlements`, 0086: the first of them). Read by `rowid` it
 * answered "no such column", and the spec was red in EXEC-SENT-1's gate of 2026-11-30: no session of the item ran it. It stands
 * here, beside its integration test, so that a table it cannot read is found by a session's own checks.
 */
export function rowsPrint(db: Db): string {
  const hash = createHash('sha256')
  db.transaction(() => {
    for (const name of tablesOf(db)) hash.update(name).update(JSON.stringify(db.prepare(`SELECT * FROM "${name}" ORDER BY ${orderOf(db, name)}`).all()))
  })()
  return hash.digest('hex')
}

export const tablesOf = (db: Db): string[] =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]).map(({ name }) => name)

function orderOf(db: Db, table: string): string {
  const { wr } = db.prepare("SELECT wr FROM pragma_table_list WHERE schema = 'main' AND name = ?").get(table) as { wr: number }
  if (wr === 0) return 'rowid'
  const key = db.prepare('SELECT name FROM pragma_table_info(?) WHERE pk > 0 ORDER BY pk').all(table) as { name: string }[]
  return key.map(({ name }) => `"${name}"`).join(', ')
}
