import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS, DEFAULT_PROP_RULES } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { getGuardSettings, saveDayRules, saveGuardThresholds, savePropRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0042 against a journal that already has guard settings in it** (PROP-2, D-672), and the seven columns'
 * own guarantees held at the table: raw SQL for every CHECK, because a restore inserts rows directly.
 */
const MIGRATION = '0042_prop_challenge.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0042-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0041.db'))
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

const ADDED = {
  prop_daily_dd_max_bp: null, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: null, prop_total_dd_mode: 'static',
  prop_phase: null, prop_target_bp: null, prop_min_trading_days: null,
}

describe('0042 on a journal that already exists', () => {
  it('is the one after 0041, and the last', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0041_day_rules.sql')
    expect(all.at(-1)).toBe(MIGRATION)
  })

  it('keeps every account and every saved setting, and starts every ceiling off', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', account_type: 'PROP', mt5_account_number: 96_440 }))
    journal.prepare('INSERT INTO account_guard_settings (account_id, prop_open_risk_max_bp, budget_bp, updated_at) VALUES (?, 200, 150, ?)').run(account.id, INSTANT)
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all()]
    const [accounts, rows] = everything()

    apply()

    const [accountsAfter, rowsAfter] = everything()
    expect(accountsAfter).toEqual(accounts)
    expect(rowsAfter).toEqual((rows as Record<string, unknown>[]).map((row) => ({ ...row, ...ADDED })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing. */
  it('gives an existing row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()

    const row = journal.prepare(`SELECT ${Object.keys(ADDED).join(', ')} FROM account_guard_settings WHERE account_id = ?`).get(saved.id)
    expect(row).toEqual(Object.fromEntries(Object.keys(ADDED).map((key) => [key, DEFAULT_GUARD_SETTINGS[key as keyof typeof ADDED]])))
  })

  it('saves and reads back the prop rules, and no other form’s save writes them', () => {
    const account = createAccount(temp.db, makeAccount())
    const fenefx = {
      ...DEFAULT_PROP_RULES, prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200, prop_phase: '1' as const, prop_target_bp: 1_000, prop_min_trading_days: 5,
    }
    expect(savePropRules(temp.db, account.id, fenefx, INSTANT)).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...fenefx })
    saveGuardThresholds(temp.db, account.id, { ...DEFAULT_GUARD_THRESHOLDS, budget_bp: 150 }, INSTANT)
    saveDayRules(temp.db, account.id, { max_trades_per_day: 2, end_moods: [], balance_intraday: 0 }, INSTANT)
    expect(getGuardSettings(temp.db, account.id)).toMatchObject(fenefx)
  })
})


describe('the prop firm’s ceilings, at the table', () => {
  const insert = (column: string, value: unknown) => {
    const account = createAccount(temp.db, makeAccount())
    return () => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(account.id, value, INSTANT)
  }

  it.each([
    ['prop_daily_dd_max_bp', 'prop_daily_dd_max_bp_in_range', [0, 10_001, 2.5]],
    ['prop_total_dd_max_bp', 'prop_total_dd_max_bp_in_range', [0, 10_001, 12.5]],
    ['prop_target_bp', 'prop_target_bp_in_range', [0, 10_001, 1.5]],
    ['prop_min_trading_days', 'prop_min_trading_days_in_range', [0, 366, 4.5]],
    ['prop_daily_dd_basis', 'prop_daily_dd_basis_is_known', ['equity_now', 'EQUITY', '']],
    ['prop_total_dd_mode', 'prop_total_dd_mode_is_known', ['TRAILING', 'peak']],
    ['prop_phase', 'prop_phase_is_known', ['3', 'FUNDED', 1]],
  ] as const)('refuses a %s out of its range or its names', (column, constraint, values) => {
    for (const value of values) expect(insert(column, value)).toThrow(refusedBy(constraint))
  })

  it('takes every boundary, and none for every setting that may be off', () => {
    for (const [column, value] of [['prop_daily_dd_max_bp', 1], ['prop_daily_dd_max_bp', 10_000], ['prop_min_trading_days', 365], ['prop_phase', 'funded'], ['prop_phase', null], ['prop_target_bp', null]] as const) {
      expect(insert(column, value)).not.toThrow()
    }
  })

  it('refuses no basis and no mode at all', () => {
    expect(insert('prop_daily_dd_basis', null)).toThrow(/NOT NULL constraint failed/)
    expect(insert('prop_total_dd_mode', null)).toThrow(/NOT NULL constraint failed/)
  })
})
