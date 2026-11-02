import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { localDay } from '../../shared/time.ts'
import { openDb } from '../db/connection.ts'
import { DB_FILE, EXPORT_ROOT } from '../db/paths.ts'
import { AnalyticsRefused, exportAnalytics } from './export.ts'

/**
 * What the CLI runs against: this process's own journal and export root, unless a test names others — the one test
 * that holds the page's «ذخیرهٔ CSV» to these bytes runs this very `main` (STATS-1A, D-899).
 */
export interface CliDeps {
  readonly dbFile: string
  readonly exportRoot: string
  readonly today: () => string
  readonly tempName: () => string
}

const OWN: CliDeps = { dbFile: DB_FILE, exportRoot: EXPORT_ROOT, today: () => localDay(), tempName: () => randomUUID() }

/**
 * **`pnpm export:analytics [--account <id>] [--from <day> --to <day>]`** (ANALYTICS-1).
 *
 * Opens `HAMRAH_DATA_ROOT`'s journal **read-only**, as `pnpm db:check-rb` does — safe beside the running journal
 * server, which it neither needs nor touches. Writes to the export root (`C:\Forex Trading\journal-exports` for his
 * journal; a simulator's own `exports\`), never under `data\`. Exits 1 with the reason when refused.
 */
export function main(argv: readonly string[] = process.argv.slice(2), deps: CliDeps = OWN): number {
  const { values } = parseArgs({ args: [...argv], options: { account: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } })
  const db = openDb(deps.dbFile, { readonly: true })
  try {
    const written = exportAnalytics({
      db, exportRoot: deps.exportRoot, accountId: values.account ?? null, from: values.from ?? null, to: values.to ?? null,
      today: deps.today(), tempName: deps.tempName(),
    })
    console.log(`analytics export (${written.mode}, read-only) of ${deps.dbFile}`)
    console.log(`written: ${written.folder}`)
    for (const [view, n] of Object.entries(written.rows)) console.log(`  ${view}.csv  ${String(n)} row(s)`)
    return 0
  } catch (cause: unknown) {
    if (!(cause instanceof AnalyticsRefused)) throw cause
    console.error(cause.message)
    return 1
  } finally {
    db.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = main()
