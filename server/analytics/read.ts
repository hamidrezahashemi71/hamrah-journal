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
 * **Another read first, then the datasets it asks for — one snapshot** (PLAYS-1B, D-996): «تکمیل داده‌ها» lists the cards a
 * press settles, then reads the datasets over the range that covers them (a leg 1 may be filed before the page's range),
 * in the one read transaction — so a card listed is a card with a row.
 */
export function readAnalyticsAfter<T>(db: Db, first: (db: Db) => T, scopeOf: (found: T) => Scope): { readonly found: T; readonly datasets: Dataset[] } {
  installAnalyticsViews(db)
  return db.transaction(() => {
    const found = first(db)
    return { found, datasets: readDatasets(db, scopeOf(found)) }
  })()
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
