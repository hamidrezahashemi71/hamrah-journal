import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { ALERT_VOIDS_MIGRATION, countVoids } from './alert-voids-0072.ts'
import { openDb } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { main } from './migrate-cli.ts'
import { dataPathsOf } from './paths.ts'

/**
 * **`pnpm db:migrate` names each row 0072 voids before it runs** (his Q1 of 2026-11-17: rule, level, time — not only the
 * count; D-1008), and has voided exactly that many when it is done. No port is bound: `portFree` is a fake, as in
 * `migrate-cli.integration.test.ts`. Red-proof, against this file alone: `sayVoids` not called — the lines were missing.
 */
let scratch: string
let logs: string[]
let errors: string[]

beforeEach(() => {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-migrate-voids-'))
  logs = []
  errors = []
  vi.spyOn(console, 'log').mockImplementation((line: unknown) => { logs.push(String(line)) })
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => { errors.push(String(line)) })
})
afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = undefined
  fs.rmSync(scratch, { recursive: true, force: true })
})

/** His journal as it stood before the release: at 0071, holding the 16th's false R1 and R30 and R30's true `ok`. */
function hisJournalAt0071(root: string): void {
  const subset = path.join(scratch, 'migrations-before-0072')
  fs.mkdirSync(subset, { recursive: true })
  for (const file of fs.readdirSync(MIGRATIONS_DIR).filter((name) => name.endsWith('.sql') && name < ALERT_VOIDS_MIGRATION)) {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(subset, file))
  }
  fs.mkdirSync(root, { recursive: true })
  const db = openDb(dataPathsOf(root).dbFile)
  try {
    migrateDeliberately(db, subset)
    const his = createAccount(db, makeAccount({ mt5_account_number: 53_270_668 })).id
    const row = (rule: string, step: number, time: string, local: string, measured: Record<string, number | string>) => recordAlert(db, {
      id: testId('alert'), account_id: his, rule, level: 3, subject: '', step, broker_day: '2026-11-16', broker_time: `2026-11-16T${time}`,
      day: '2026-11-16', occurred_at: `2026-11-16T${local}+03:30`, measured,
    })
    row('R1', 100, '16:34:22', '18:04:22', { limit_minor: 15, balance_at_day_start_minor: 492 })
    row('R30', 0, '16:34:22', '18:04:22', { state: 'breach', limit_minor: 25, base_minor: 492 })
    row('R30', 1, '16:58:45', '18:28:45', { state: 'ok', limit_minor: 50_000, base_minor: 1_000_000 })
  } finally {
    db.close()
  }
}

describe('db:migrate on his journal before 0072', () => {
  it('names each row it voids — rule, level, his time and the broker’s — then voids exactly those', async () => {
    const root = path.join(scratch, 'data')
    hisJournalAt0071(root)
    await main({ env: { HAMRAH_SIM_ROOT: path.join(scratch, 'hamrah-sim') }, dataRoot: root, portFree: () => Promise.resolve() })

    expect(errors).toEqual([])
    expect(process.exitCode).toBeUndefined()
    expect(logs).toContain('db:migrate — 0072 voids 2 alert row(s) of 53270668 on broker day 2026-11-16 (D-1008) — kept, with their evidence, and counted nowhere:')
    expect(logs).toContain('db:migrate —   R1 level 3 at 2026-11-16T18:04:22+03:30 (broker 2026-11-16T16:34:22) — sized-from-the-start')
    expect(logs).toContain('db:migrate —   R30 level 3 at 2026-11-16T18:04:22+03:30 (broker 2026-11-16T16:34:22) — sized-from-the-start')
    expect(logs.some((line) => line.startsWith('db:migrate — applied') && line.includes(ALERT_VOIDS_MIGRATION))).toBe(true)
    const db = openDb(dataPathsOf(root).dbFile)
    try {
      expect(countVoids(db)).toBe(2)
    } finally {
      db.close()
    }
  })
})
