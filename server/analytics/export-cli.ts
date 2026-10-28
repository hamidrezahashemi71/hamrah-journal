import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

import { localDay } from '../../shared/time.ts'
import { openDb } from '../db/connection.ts'
import { DB_FILE, EXPORT_ROOT } from '../db/paths.ts'
import { AnalyticsRefused, exportAnalytics } from './export.ts'

/**
 * **`pnpm export:analytics [--account <id>] [--from <day> --to <day>]`** (ANALYTICS-1).
 *
 * Opens `HAMRAH_DATA_ROOT`'s journal **read-only**, as `pnpm db:check-rb` does — safe beside the running journal
 * server, which it neither needs nor touches. Writes to the export root (`C:\Forex Trading\journal-exports` for his
 * journal; a simulator's own `exports\`), never under `data\`. Exits 1 with the reason when refused.
 */
export function main(argv: readonly string[] = process.argv.slice(2)): number {
  const { values } = parseArgs({ args: [...argv], options: { account: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } })
  const db = openDb(DB_FILE, { readonly: true })
  try {
    const written = exportAnalytics({
      db, exportRoot: EXPORT_ROOT, accountId: values.account ?? null, from: values.from ?? null, to: values.to ?? null,
      today: localDay(), tempName: randomUUID(),
    })
    console.log(`analytics export (${written.mode}, read-only) of ${DB_FILE}`)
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
