import { pathToFileURL } from 'node:url'

import { formatRbReport, rbReport } from '../domain/rb-check.ts'
import { readRbFacts } from '../repository/rb-check.ts'
import { openDb, type Db } from './connection.ts'
import { DB_FILE } from './paths.ts'

/**
 * **`pnpm db:check-rb` — D-312's read-only check, which the owner runs before migration 0014** (day 23B-1b).
 *
 * It opens the journal **read-only** (`openDb(…, { readonly: true })`): it cannot write a row, a pragma or a
 * checkpoint, so it is safe beside the running journal server, which it neither needs nor touches. The file is
 * `HAMRAH_DATA_ROOT`'s `hamrah.db` (by default `data/hamrah.db`), or the path given as its one argument.
 */
export function openForCheck(file: string): Db {
  return openDb(file, { readonly: true })
}

export function main(file: string = process.argv[2] ?? DB_FILE): void {
  const db = openForCheck(file)
  try {
    const lines = formatRbReport(rbReport(readRbFacts(db)))
    console.log(`R-b check (read-only) of ${file}`)
    for (const line of lines) console.log(line)
  } finally {
    db.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
