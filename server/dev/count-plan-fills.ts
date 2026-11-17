import fs from 'node:fs'
import { pathToFileURL } from 'node:url'

import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { openDb, type Db } from '../db/connection.ts'
import { listUnlinkedFills, listUnnamedOrders, type UnlinkedFill, type UnnamedOrders } from '../repository/unlinked-fills.ts'

/**
 * **`node server/dev/count-plan-fills.ts "<hamrah.db>"` — the owner's read-only count** (UX-9 4a, his Q1; D-1012): his
 * past trades whose position came from an executor order of a plan, and that carry no plan.
 *
 * - **It never writes.** The one factory opens the file read-only (`openDb`, which then sets no `journal_mode`), and
 *   `query_only` refuses any write besides. Both reads run in one transaction, so they see one moment of the journal.
 *   It may be run while his journal is running. With the journal stopped, SQLite may leave an empty `-wal`/`-shm` beside
 *   the file — that is SQLite's own, not a change to the journal.
 * - **It refuses in a sentence**, never a stack: no path, no file, a file that is not a journal.
 * - It prints the count, one line per trade, and the orders whose fill the ledger cannot name (M6). It fills nothing:
 *   the owner ruled the back-fill out until this counts any (his Q1).
 */
export function openForCount(file: string): Db {
  const db = openDb(file, { readonly: true })
  db.pragma('query_only = 1')
  return db
}

const hhmm = (instant: string): string => instant.slice(11, 16)

/** SQLite's own sixteen-byte header — read before any open, so a stray file is refused without a handle left on it. */
function isSqliteFile(file: string): boolean {
  const head = Buffer.alloc(16)
  const fd = fs.openSync(file, 'r')
  try {
    fs.readSync(fd, head, 0, 16, 0)
  } finally {
    fs.closeSync(fd)
  }
  return head.toString('latin1') === 'SQLite format 3\u0000'
}

export function runCount(file: string | undefined, out: (line: string) => void): number {
  if (file === undefined || file === '') {
    out('Name the journal file: node server/dev/count-plan-fills.ts "C:\\Forex Trading\\hamrah-data\\hamrah.db". Nothing was read.')
    return 2
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    out(`There is no file at ${file}. Nothing was read.`)
    return 2
  }
  if (!isSqliteFile(file)) {
    out(`${file} is not a journal: it is not a SQLite database. Nothing was read.`)
    return 2
  }
  const tradeKind = kindFilledFrom('DEAL', 'opening')?.id
  if (tradeKind === undefined) throw new Error('the registry names no kind a deal opens') // a defect, not his input
  let db: Db
  try {
    db = openForCount(file)
  } catch (cause: unknown) {
    out(`${file} could not be opened read-only (${cause instanceof Error ? cause.message : String(cause)}). Nothing was read.`)
    return 2
  }
  try {
    const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((row) => row.name))
    if (!tables.has('cards') || !tables.has('accounts')) {
      out(`${file} is not a journal: it holds no cards. Nothing was read.`)
      return 2
    }
    if (!tables.has('executor_orders')) {
      out('Executor fills recorded with no plan: 0 — this journal has no executor ledger yet (before migration 0044).')
      return 0
    }
    const { fills, unnamed } = db.transaction(() => ({ fills: listUnlinkedFills(db, tradeKind), unnamed: listUnnamedOrders(db) }))()
    report(fills, unnamed, out)
    return 0
  } finally {
    db.close()
  }
}

function report(fills: readonly UnlinkedFill[], unnamed: readonly UnnamedOrders[], out: (line: string) => void): void {
  out(`Executor fills recorded with no plan: ${String(fills.length)}`)
  for (const fill of fills) {
    out(`  ${fill.account} · ${fill.day} ${hhmm(fill.occurred_at)} · ${fill.position} · from plan ${fill.plan_ref ?? '(no ref)'} written ${hhmm(fill.plan_occurred_at)}`)
  }
  const hidden = unnamed.reduce((sum, row) => sum + row.n, 0)
  out(`Orders of a plan whose fill the ledger cannot name: ${String(hidden)}${hidden === 0 ? '' : ' — any of them may hide a fill this count cannot see'}`)
  for (const row of unnamed) {
    const what = row.status === 'SENT' ? 'SENT, never answered' : row.status === 'PLACED' ? 'PLACED, no end answered' : row.status === 'FILLED' ? 'FILLED, no position named' : `REFUSED ${row.refusal ?? ''}`
    out(`  ${row.account} · ${what}: ${String(row.n)}`)
  }
  out('Read only: nothing was written. Live trades and live plans only — a card in the bin is not counted.')
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCount(process.argv[2], (line) => { console.log(line) })
}
