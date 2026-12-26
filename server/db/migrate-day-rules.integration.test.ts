import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CEILING_DEFAULTS } from '../../shared/schemas/ceiling-settings.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { getGuardSettings, saveDayRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0041 against a journal that already has guard settings in it** (GREEN-2, D-663, D-664), and the two
 * columns' own guarantees held at the table: raw SQL for every CHECK, because a restore inserts rows directly.
 */
const MIGRATION = '0041_day_rules.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0041-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0040.db'))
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

describe('0041 on a journal that already exists', () => {
  it('is the one after 0040', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0040_prop_limits.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0040_prop_limits.sql')
  })

  it('keeps every account and every saved setting, and starts the two rules on their defaults', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', account_type: 'PROP', mt5_account_number: 96_440 }))
    journal.prepare('INSERT INTO account_guard_settings (account_id, max_trades_per_day, budget_bp, updated_at) VALUES (?, 2, 150, ?)').run(account.id, INSTANT)
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all()]
    const [accounts, rows] = everything()

    apply()

    const [accountsAfter, rowsAfter] = everything()
    expect(accountsAfter).toEqual(accounts)
    expect(rowsAfter).toEqual((rows as Record<string, unknown>[]).map((row) => ({ ...row, end_moods: '["IMPATIENT","GREEDY","ANGRY"]', balance_intraday: null })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing. */
  it('gives an existing row exactly what an account with no row is guarded by', () => {
    const saved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    apply()

    // Read at the table as 0041 left it — the repository will read every later column too.
    const row = journal.prepare('SELECT end_moods, balance_intraday FROM account_guard_settings WHERE account_id = ?').get(saved.id)
    expect(row).toEqual({ end_moods: JSON.stringify(DEFAULT_GUARD_SETTINGS.end_moods), balance_intraday: DEFAULT_GUARD_SETTINGS.balance_intraday })
  })

  it('saves and reads back the moods, an empty set, and both positions of the switch', () => {
    const account = createAccount(temp.db, makeAccount())
    for (const rules of [
      { max_trades_per_day: 2, end_moods: ['GREEDY' as const], balance_intraday: 0 as const, first_touch_warning: DEFAULT_GUARD_SETTINGS.first_touch_warning, missed_urge_minutes: 60, ...CEILING_DEFAULTS },
      { max_trades_per_day: null, end_moods: [], balance_intraday: 1 as const, first_touch_warning: DEFAULT_GUARD_SETTINGS.first_touch_warning, missed_urge_minutes: 60, ...CEILING_DEFAULTS },
    ]) {
      expect(saveDayRules(temp.db, account.id, rules, INSTANT)).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...rules })
    }
    expect(getGuardSettings(temp.db, createAccount(temp.db, makeAccount()).id)).toBe(DEFAULT_GUARD_SETTINGS)
  })
})

describe('the day’s rules, at the table', () => {
  it.each([['text that is no JSON', 'GREEDY'], ['an object', '{"GREEDY":1}'], ['a name alone', '"GREEDY"']])('refuses moods held as %s', (_name, value) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => temp.db.prepare('INSERT INTO account_guard_settings (account_id, end_moods, updated_at) VALUES (?, ?, ?)').run(account.id, value, INSTANT))
      .toThrow(refusedBy('end_moods_is_an_array'))
  })

  it('refuses no moods at all — an empty set is an empty array', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => temp.db.prepare('INSERT INTO account_guard_settings (account_id, end_moods, updated_at) VALUES (?, NULL, ?)').run(account.id, INSTANT))
      .toThrow(/NOT NULL constraint failed/)
  })

  it('refuses a balance switch that is not 0, 1 or none', () => {
    const account = createAccount(temp.db, makeAccount())
    for (const value of [2, -1, 0.5]) {
      expect(() => temp.db.prepare('INSERT INTO account_guard_settings (account_id, balance_intraday, updated_at) VALUES (?, ?, ?)').run(account.id, value, INSTANT))
        .toThrow(refusedBy('balance_intraday_is_a_switch'))
    }
  })
})
