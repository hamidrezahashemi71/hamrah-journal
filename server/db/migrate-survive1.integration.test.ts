import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, DEFAULT_PROP_RULES } from '../../shared/schemas/guard-settings.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { getGuardSettings, savePropRules } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0046 against a journal that already has guard settings and pyramid legs in it** (SURVIVE-1, D-777…),
 * and the five columns' own guarantees held at the table: raw SQL for every CHECK, because a restore inserts rows
 * directly.
 *
 * Red-proofs, each against this file alone: the safety's DEFAULT 100 instead of 150; an existing leg back-filled 'yes';
 * the setup list's CHECK dropped — each turned a case below red.
 */
const MIGRATION = '0046_survive1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0046-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0045.db'))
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

const ADDED = { strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null }
const LEG_COLUMNS = 'account_id, position_id, broker_day, pyramid_id, leg_index, room_before_minor, allowed_risk_minor, risk_minor, broker_time, occurred_at'
const LEG_VALUES = `?, ?, '2026-10-27', 'DEAL:342040905', 1, 20000, 7300, 7300, '2026-10-27T11:46:38', ?`

describe('0046 on a journal that already exists', () => {
  it('is the one after 0045', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0045_account_sim.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0045_account_sim.sql')
  })

  it('keeps every account, setting and leg; R32 starts off and every leg seen so far is "not recorded"', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFx-96440-10K', account_type: 'PROP', mt5_account_number: 96_440 }))
    journal.prepare('INSERT INTO account_guard_settings (account_id, prop_floating_loss_max_bp, budget_bp, updated_at) VALUES (?, 200, 200, ?)').run(account.id, INSTANT)
    journal.prepare(`INSERT INTO pyramid_legs (${LEG_COLUMNS}) VALUES (${LEG_VALUES})`).run(account.id, 386_788_801, INSTANT)
    const everything = (): unknown[] => [
      listAccounts(journal),
      journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all(),
      journal.prepare('SELECT * FROM pyramid_legs ORDER BY position_id').all(),
    ]
    const [accounts, rows, legs] = everything()

    apply()

    const [accountsAfter, rowsAfter, legsAfter] = everything()
    expect(accountsAfter).toEqual(accounts)
    expect(rowsAfter).toEqual((rows as Record<string, unknown>[]).map((row) => ({ ...row, ...ADDED })))
    expect(legsAfter).toEqual((legs as Record<string, unknown>[]).map((leg) => ({ ...leg, survive_state: null })))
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

  it('saves and reads back R32, the second chance and the setup list through «قوانین پراپ»', () => {
    const account = createAccount(temp.db, makeAccount())
    const his = { ...DEFAULT_PROP_RULES, prop_total_dd_max_bp: 1_200, strategy_max_dd_r_hundredths: 1_100, prop_chance_again: 0 as const, allowed_setups: ['SP2L'] }
    expect(savePropRules(temp.db, account.id, his, INSTANT)).toEqual({ ...DEFAULT_GUARD_SETTINGS, ...his })
    expect(getGuardSettings(temp.db, account.id)).toMatchObject({ allowed_setups: ['SP2L'] })
    expect(savePropRules(temp.db, account.id, { ...his, allowed_setups: null }, INSTANT)).toMatchObject({ allowed_setups: null })
  })
})

describe('the five columns, at the table', () => {
  const insert = (column: string, value: unknown) => {
    const account = createAccount(temp.db, makeAccount())
    return () => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, ?, ?)`).run(account.id, value, INSTANT)
  }

  it.each([
    ['strategy_max_dd_r_hundredths', 'strategy_max_dd_r_in_range', [0, 10_001, 11.5]],
    ['survival_safety_hundredths', 'survival_safety_in_range', [99, 501, 1.5]],
    ['prop_chance_again', 'prop_chance_again_is_a_switch', [2, -1, 'no']],
    ['allowed_setups', 'allowed_setups_is_an_array', ['SP2L', '{"a":1}', '[']],
  ] as const)('refuses a %s out of its range or its shape', (column, constraint, values) => {
    for (const value of values) expect(insert(column, value)).toThrow(refusedBy(constraint))
  })

  it('takes every boundary, and none where R32 and the list may be off', () => {
    for (const [column, value] of [
      ['strategy_max_dd_r_hundredths', 1], ['strategy_max_dd_r_hundredths', 10_000], ['strategy_max_dd_r_hundredths', null],
      ['survival_safety_hundredths', 100], ['survival_safety_hundredths', 500], ['allowed_setups', '[]'], ['allowed_setups', null],
    ] as const) {
      expect(insert(column, value)).not.toThrow()
    }
  })

  it('refuses no safety and no second-chance answer at all', () => {
    expect(insert('survival_safety_hundredths', null)).toThrow(/NOT NULL constraint failed/)
    expect(insert('prop_chance_again', null)).toThrow(/NOT NULL constraint failed/)
  })

  it('holds a leg’s state to the four answers, or none', () => {
    const account = createAccount(temp.db, makeAccount())
    const leg = (position: number, state: unknown) => () =>
      temp.db.prepare(`INSERT INTO pyramid_legs (${LEG_COLUMNS}, survive_state) VALUES (${LEG_VALUES}, ?)`).run(account.id, position, INSTANT, state)
    expect(leg(1, 'maybe')).toThrow(refusedBy('leg_survive_state_is_known'))
    expect(leg(2, 'YES')).toThrow(refusedBy('leg_survive_state_is_known'))
    for (const [position, state] of [[3, 'yes'], [4, 'at_risk'], [5, 'no'], [6, 'unknown'], [7, null]] as const) expect(leg(position, state)).not.toThrow()
  })
})
