import { openDb, type Db } from '../db/connection.ts'
import type { Table } from '../domain/stats/rows.ts'
import { DERIVERS, readDatasets, type Dataset, type Derivers, type Scope } from './datasets.ts'
import { installAnalyticsViews } from './install.ts'

/**
 * **The one read of the analytics datasets** (ANALYTICS-1, D-792; STATS-1A, D-898) — what `pnpm export:analytics`, the
 * page's «ذخیرهٔ CSV» and the statistics page all read through: the TEMP views installed on this connection, then every
 * dataset in ONE deferred read transaction, which pins one WAL snapshot beside his journal server's writes — so a frozen
 * `stop` and the derived `r` beside it are of the same instant. Writes nothing; allowed on a read-only connection.
 */
export function readAnalyticsOn(db: Db, scope: Scope, derivers: Derivers = DERIVERS): Dataset[] {
  installAnalyticsViews(db)
  return db.transaction(() => readDatasets(db, scope, derivers))()
}

/**
 * **A read on its own read-only connection to the journal**, closed after — as the CLI opens it (`openDb`'s `readonly`).
 * The server's own connection is never handed to a reader: this one cannot write, and its TEMP views die with it.
 */
export function withReadOnly<T>(dbFile: string, read: (db: Db) => T): T {
  const db = openDb(dbFile, { readonly: true })
  try {
    return read(db)
  } finally {
    db.close()
  }
}

/** The datasets as the statistics read them — each with its CSV header and cells (`server/domain/stats/rows.ts`). */
export const tablesOf = (datasets: readonly Dataset[]): Table[] =>
  datasets.map((dataset) => ({ view: dataset.view, header: dataset.columns.map((column) => column.name), rows: dataset.rows }))
