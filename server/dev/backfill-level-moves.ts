import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { positionSubject } from '../../shared/live-guard/facts.ts'
import { formatScaled } from '../../shared/price.ts'
import type { LevelReading } from '../../shared/schemas/level-move.ts'
import { recorderSources, type RecorderFileEntry } from '../../shared/stops/recorder-file.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { openDb, type Db } from '../db/connection.ts'
import { servedElsewhere } from '../db/live-config.ts'
import { DATA_ROOT, DB_FILE } from '../db/paths.ts'
import { assertPortFree, JOURNAL_SERVER_PORT, PortTaken } from '../http/listen.ts'
import { readRecorderMoves, recordRecorderMoves } from '../live/level-moves.ts'
import { notifyFolder } from '../live/notify-files.ts'
import { listAccounts } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'

/**
 * **`pnpm moves:backfill [--dry-run]` — the owner's one read of the recorder files already there** (STOP-HIST-1,
 * D-571). Run once, after `pnpm db:migrate` and before `install-startup.ps1 -Start`: it stores, with source
 * `BACKFILL`, every SL/TP move of today's positions and of the ones still open, for each account bound to a login.
 *
 * - **It reads the files from disk** — MetaTrader's Common folder, the one the connector reads — so it needs neither
 *   the journal server nor the connector, and is run while both are stopped. "Still open" is a position with lines and
 *   no `EXIT` line yet: the connector is not asked.
 * - **Writing, it refuses while the journal server is up**, as `db:migrate` does: that server holds the database open.
 *   `--dry-run` opens it read-only, writes nothing, and can be run at any time.
 * - **Writing, it refuses the journal `hamrah-live` serves when run from a development tree** (DEPLOY-1, D-969): its
 *   code there is unreleased. Run it from the live checkout.
 * - **It stores a line once** (`uq_level_move`): run twice, or after the live tick has kept the same lines, it adds
 *   nothing. It prints, per position, what the files hold — never a move they do not.
 */
export interface BackfillReport {
  readonly login: number
  readonly brokerDay: string | null
  readonly readings: readonly LevelReading[]
  readonly added: number
  /** Why this login was not read: no clock measured yet, or no event file of it. */
  readonly skipped: string | null
}

export function readRecorderFolder(folder: string, login: number): RecorderFileEntry[] {
  if (!fs.existsSync(folder)) return []
  return fs.readdirSync(folder)
    .filter((name) => name.startsWith(`events-${String(login)}-`) && name.endsWith('.csv'))
    .sort()
    .map((name) => {
      try {
        return { name, text: fs.readFileSync(path.join(folder, name), 'latin1') }
      } catch {
        return { name, unreadable: true }
      }
    })
}

export function backfillLevelMoves(db: Db, input: {
  readonly filesOf: (login: number) => readonly RecorderFileEntry[]
  readonly now: Date
  readonly newId: () => string
  readonly write: boolean
}): BackfillReport[] {
  return listAccounts(db).flatMap((account): BackfillReport[] => {
    const login = account.mt5_account_number
    if (login === null) return []
    const basis = clockBasis(listOffsetsFor(db, account.id, login), null)
    if (basis === null || basis.storedFrom === null) return [{ login, brokerDay: null, readings: [], added: 0, skipped: 'no broker clock measured yet' }]
    const brokerNow = brokerNowUnix(input.now, basis.storedFrom.offset_minutes)
    const entries = input.filesOf(login)
    if (entries.length === 0) return [{ login, brokerDay: brokerDayOfUnix(brokerNow), readings: [], added: 0, skipped: 'no event file' }]

    const events = recorderSources(entries).events.filter((event) => event.account === login)
    const exited = new Set(events.filter((event) => event.type === 'EXIT').map((event) => positionSubject(event.position)))
    const openTickets = new Set(events.map((event) => positionSubject(event.position)).filter((ticket) => !exited.has(ticket)))
    const read = { accountId: account.id, login, entries, openTickets, dayStartUnix: brokerDayStart(brokerNow) }
    const brokerDay = brokerDayOfUnix(brokerNow)
    if (!input.write) return [{ login, brokerDay, readings: readRecorderMoves(db, read), added: 0, skipped: null }]
    const { readings, added } = recordRecorderMoves(db, { ...read, source: 'BACKFILL', newId: input.newId, at: nowIsoWithOffset(input.now) })
    return [{ login, brokerDay, readings, added, skipped: null }]
  })
}

function print(reports: readonly BackfillReport[], write: boolean): void {
  for (const report of reports) {
    console.log(`\n  login ${String(report.login)} — broker day ${report.brokerDay ?? '?'}${report.skipped === null ? '' : ` — skipped: ${report.skipped}`}`)
    let ticket = ''
    for (const reading of report.readings) {
      if (reading.position_ticket !== ticket) console.log(`    ${(ticket = reading.position_ticket)}`)
      console.log(`      ${reading.broker_time}  ${reading.level}  ${reading.to_scaled === null ? 'removed' : formatScaled(reading.to_scaled, reading.price_scale)}`)
    }
    if (report.skipped === null) console.log(write ? `    ${String(report.added)} new row(s) stored` : '    dry run: nothing stored')
  }
}

export async function main(args: readonly string[]): Promise<number> {
  const write = !args.includes('--dry-run')
  const folder = notifyFolder(process.env)
  if (folder === null) {
    console.error('  moves:backfill — %APPDATA% is not set, so MetaTrader’s Common folder cannot be found.')
    return 1
  }
  if (write) {
    // A development tree never writes the journal the live checkout serves (DEPLOY-1, D-969; data-integrity-reviewer m-a).
    const served = servedElsewhere(path.resolve(fileURLToPath(new URL('../..', import.meta.url))), DATA_ROOT)
    if (served !== null) {
      console.error(served)
      return 1
    }
    try {
      await assertPortFree(JOURNAL_SERVER_PORT)
    } catch (cause: unknown) {
      if (!(cause instanceof PortTaken)) throw cause
      console.error(`  moves:backfill — refusing: something is listening on ${String(JOURNAL_SERVER_PORT)}, almost certainly the journal server,\n  which has this database open. Run it while the journal is stopped (install-startup.ps1 -Stop, then -Start after),\n  or add --dry-run to only see what it would store.`)
      return 1
    }
  }
  const db = openDb(DB_FILE, write ? {} : { readonly: true })
  try {
    print(backfillLevelMoves(db, { filesOf: (login) => readRecorderFolder(folder, login), now: new Date(), newId: () => crypto.randomUUID(), write }), write)
    return 0
  } finally {
    db.close()
  }
}

// Run only as the script, so a test can import this without touching his journal.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await main(process.argv.slice(2))
}
