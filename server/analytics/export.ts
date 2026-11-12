import fs from 'node:fs'
import path from 'node:path'

import { LocalDaySchema } from '../../shared/schemas/primitives.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'
import { realOf, within } from '../db/e2e-root.ts'
import { DEFAULT_DATA_ROOT, servedJournalRootsHere } from '../db/paths.ts'
import { folderOf } from '../domain/day-export/names.ts'
import { writeFolderWhole } from '../export/write-package.ts'
import { countAccountsOfType, countAccountsOtherThan, getAccount, listAccounts } from '../repository/accounts.ts'
import { datasetCsv } from './csv.ts'
import type { Derivers } from './datasets.ts'
import { dataDictionary, SCHEMA_VERSION } from './dictionary.ts'
import { readAnalyticsOn } from './read.ts'

/** Why an export was not written — said in a sentence, and nothing was written. */
export class AnalyticsRefused extends Error {}

export interface AnalyticsRequest {
  /** A connection that only reads — `openDb(file, { readonly: true })` from the CLI. */
  readonly db: Db
  readonly exportRoot: string
  readonly accountId: string | null
  readonly from: string | null
  readonly to: string | null
  /** His local day now (`localDay()`): the folder's day when no `--to` names one. */
  readonly today: string
  readonly tempName: string
  /** The journal's own data folder, which an export is never written into. His `data/` unless a test says otherwise. */
  readonly protectedRoot?: string
  /** His live journal (`hamrah-live\live.json`, D-973) — never written into either, whichever journal this exports. */
  readonly servedRoots?: readonly string[]
  readonly derivers?: Derivers
}

export interface AnalyticsWritten {
  readonly folder: string
  readonly mode: JournalInstance
  readonly rows: Readonly<Record<string, number>>
}

export const SCHEMA_FILE = 'schema_version.txt'

/**
 * **`pnpm export:analytics` — the four datasets, their dictionary and a version line, written whole** (ANALYTICS-1).
 *
 * Reads only: the views are TEMP views on this connection (D-792) and nothing is written to the journal or under its
 * data folder. One folder holds one mode: a SIM journal's export refuses a folder a WORK export wrote, and the other way
 * round (SIM-D3, D-794). Nothing in any file depends on the clock, so the same journal exports to the same bytes.
 */
export function exportAnalytics(request: AnalyticsRequest): AnalyticsWritten {
  const { db, accountId, from, to, today } = request
  const range = rangeOf(from, to)
  const root = path.resolve(request.exportRoot)
  const guarded = [request.protectedRoot ?? DEFAULT_DATA_ROOT, ...(request.servedRoots ?? servedJournalRootsHere())].map((folder) => path.resolve(folder))
  // By the real path too, as `simRefusals` does: a junction, a symlink or an 8.3 name for `data\` is still `data\`.
  if (guarded.some((folder) => within(root, folder) || within(realOf(root), realOf(folder)))) {
    throw new AnalyticsRefused(`refused: ${root} is inside the journal's data folder, and an export is never written there`)
  }

  const mode = modeOf(db)
  const account = accountId === null ? null : getAccount(db, accountId)
  if (accountId !== null && account === null) throw new AnalyticsRefused(`refused: this journal has no account ${accountId}`)
  const name = `analytics-${account === null ? 'all' : folderOf(account, listAccounts(db))}-${to ?? today}`
  refuseOtherMode(path.join(root, name), mode)

  // ONE snapshot for every read (data-integrity-reviewer): this runs beside his journal server, whose sync may write
  // between two of the export's queries — `readAnalyticsOn` reads them all in one deferred transaction (D-898).
  const datasets = readAnalyticsOn(db, { accountId, ...range }, request.derivers)
  fs.mkdirSync(root, { recursive: true })
  writeFolderWhole(root, name, request.tempName, (temporary) => {
    for (const dataset of datasets) fs.writeFileSync(path.join(temporary, `${dataset.view}.csv`), datasetCsv(dataset), 'utf8')
    fs.writeFileSync(path.join(temporary, 'DATA_DICTIONARY.md'), dataDictionary(datasets, mode), 'utf8')
    fs.writeFileSync(path.join(temporary, SCHEMA_FILE), `schema_version=${String(SCHEMA_VERSION)}\r\nmode=${mode}\r\n`, 'utf8')
  })
  return { folder: path.join(root, name), mode, rows: Object.fromEntries(datasets.map((dataset) => [dataset.view, dataset.rows.length])) }
}

function rangeOf(from: string | null, to: string | null): { from: string; to: string } {
  if (from === null && to === null) return { from: '0000-01-01', to: '9999-12-31' }
  if (from === null || to === null) throw new AnalyticsRefused('refused: give both --from and --to, or neither')
  for (const day of [from, to]) {
    if (!LocalDaySchema.safeParse(day).success) throw new AnalyticsRefused(`refused: ${day} is not a day (YYYY-MM-DD)`)
  }
  if (from > to) throw new AnalyticsRefused(`refused: --from ${from} is after --to ${to}`)
  return { from, to }
}

/** WORK or SIM, read from the journal's own accounts. A journal holding both is not one his tools can trust (SIM-D7). */
function modeOf(db: Db): JournalInstance {
  const sim = countAccountsOfType(db, 'SIM')
  const other = countAccountsOtherThan(db, 'SIM')
  if (sim > 0 && other > 0) {
    throw new AnalyticsRefused(`refused: this journal holds ${String(sim)} SIM and ${String(other)} other account(s); WORK and SIM are never exported together`)
  }
  return sim > 0 ? 'SIM' : 'WORK'
}

/** A folder an export of the other mode wrote — or one this exporter did not write — is never written over (D-794). */
function refuseOtherMode(target: string, mode: JournalInstance): void {
  if (!fs.existsSync(target)) return
  const marker = path.join(target, SCHEMA_FILE)
  const written = fs.existsSync(marker) ? /^mode=(WORK|SIM)\r?$/m.exec(fs.readFileSync(marker, 'utf8'))?.[1] : undefined
  if (written === undefined) throw new AnalyticsRefused(`refused: ${target} exists and is not an analytics export (no ${SCHEMA_FILE} naming its mode)`)
  if (written !== mode) throw new AnalyticsRefused(`refused: ${target} holds a ${written} export, and this is a ${mode} journal — WORK and SIM never share a folder`)
}
