import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0040 against a journal that already has guard settings in it** (PROP-1, D-644), and the three columns'
 * own guarantees held at the table: raw SQL for every CHECK, because a restore inserts rows directly.
 */
const MIGRATION = '0040_prop_limits.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0040-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0039.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

describe('0040 on a journal that already exists', () => {
  it('is the one after 0039', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0039_session_notes.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0039_session_notes.sql')
  })

  it('keeps every account and every saved threshold, and starts both limits off', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    journal.prepare('INSERT INTO account_guard_settings (account_id, drawdown_max_bp, budget_bp, updated_at) VALUES (?, 300, 150, ?)').run(account.id, INSTANT)
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all()]
    const [accounts, rows] = everything()

    apply()

    const [accountsAfter, rowsAfter] = everything()
    expect(accountsAfter).toEqual(accounts)
    expect(rowsAfter).toEqual((rows as Record<string, unknown>[]).map((row) => ({ ...row, prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod' })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing. */
  it('gives an existing row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()

    // Read at the table as 0040 left it — the repository reads every later column too (0041 and on).
    const row = journal.prepare('SELECT prop_open_risk_max_bp, prop_floating_loss_max_bp, prop_basis FROM account_guard_settings WHERE account_id = ?').get(saved.id)
    const { prop_open_risk_max_bp, prop_floating_loss_max_bp, prop_basis } = DEFAULT_GUARD_SETTINGS
    expect(row).toEqual({ prop_open_risk_max_bp, prop_floating_loss_max_bp, prop_basis })
  })

  it('saves and reads back both limits and the equity basis', () => {
    const account = createAccount(temp.db, makeAccount())
    const settings = { ...DEFAULT_GUARD_SETTINGS, prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 150, prop_basis: 'equity_now' as const }
    expect(saveGuardSettings(temp.db, account.id, settings, INSTANT)).toEqual(settings)
  })
})

describe('the prop limits, at the table', () => {
  it.each(['prop_open_risk_max_bp', 'prop_floating_loss_max_bp'])('refuses %s outside 1 … 10000, and a fraction', (column) => {
    const account = createAccount(temp.db, makeAccount())
    for (const value of [0, 10_001, 1.5]) {
      expect(() => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(account.id, value, INSTANT))
        .toThrow(refusedBy(`${column}_in_range`))
    }
    expect(() => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, 10000, ?)`).run(account.id, INSTANT)).not.toThrow()
  })

  it('refuses a basis it does not know, and a null one', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => temp.db.prepare("INSERT INTO account_guard_settings (account_id, prop_basis, updated_at) VALUES (?, 'equity', ?)").run(account.id, INSTANT))
      .toThrow(refusedBy('prop_basis_is_known'))
    expect(() => temp.db.prepare('INSERT INTO account_guard_settings (account_id, prop_basis, updated_at) VALUES (?, NULL, ?)').run(account.id, INSTANT))
      .toThrow(/NOT NULL constraint failed/)
  })
})
