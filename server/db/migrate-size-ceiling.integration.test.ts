import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CEILING_BOUNDS, CEILING_DEFAULTS } from '../../shared/schemas/ceiling-settings.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0097 on a journal that already exists** (SIZE-CEIL-1, D-1251): the four figures of a new plan's ceiling on
 * `account_guard_settings`, each with a constant default — every row kept exactly, no rebuild. The table's DEFAULTs, the
 * stored row's and `DEFAULT_GUARD_SETTINGS` are one set of numbers in three places, held equal here. Raw SQL for every CHECK,
 * since a restore inserts rows directly.
 */
const MIGRATION = '0097_size_ceiling.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
type Column = keyof typeof CEILING_DEFAULTS
const COLUMNS = Object.keys(CEILING_DEFAULTS) as Column[]

let temp: TempDb
let scratch: string
let journal: Db
let saved: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0097-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0096.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  saved = createAccount(journal, makeAccount({ name: 'FeneFX' })).id
  createAccount(journal, makeAccount({ name: 'No row' }))
  journal.prepare('INSERT INTO account_guard_settings (account_id, max_trades_per_day, prop_open_risk_max_bp, updated_at) VALUES (?, 3, 200, ?)').run(saved, '2026-12-26T09:00:00+03:30')
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const rows = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM account_guard_settings ORDER BY account_id').all() as Record<string, unknown>[]
const set = (column: Column, value: unknown): void => {
  journal.prepare(`UPDATE account_guard_settings SET ${column} = @value WHERE account_id = @id`).run({ value, id: saved })
}
const read = (column: Column): unknown => journal.prepare(`SELECT ${column} AS value, typeof(${column}) AS type FROM account_guard_settings WHERE account_id = ?`).get(saved)

describe('0097 on a journal that already exists', () => {
  it('is the one after 0096', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0096_plan_parts.sql')
  })

  it('keeps every row exactly, adds the four at their defaults, and writes no row for an account without one', () => {
    const before = rows()
    expect(before).toHaveLength(1)
    apply()
    expect(rows()).toEqual(before.map((row) => ({ ...row, plan_min_bp: 10, day_stop_losses: 2, day_stop_group_seconds: 60, week_kill_r_hundredths: 400 })))
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('judges a row from before it and an account with no row alike', () => {
    apply()
    const { plan_min_bp, day_stop_losses, day_stop_group_seconds, week_kill_r_hundredths } = DEFAULT_GUARD_SETTINGS
    expect({ plan_min_bp, day_stop_losses, day_stop_group_seconds, week_kill_r_hundredths }).toEqual(CEILING_DEFAULTS)
    // Read as the table holds it, never by today's repository: a later migration's column is not in this journal.
    // The rest of this row is as it was written by hand: 0018's own columns have no DEFAULT.
    expect(rows()[0]).toMatchObject({ ...CEILING_DEFAULTS, max_trades_per_day: 3, prop_open_risk_max_bp: 200 })
  })
})

describe('the four figures, at the table', () => {
  beforeEach(() => { apply() })

  it.each(COLUMNS)('%s takes both its bounds and refuses one past each, by name', (column) => {
    const { min, max } = CEILING_BOUNDS[column]
    for (const value of [min, max]) {
      set(column, value)
      expect(read(column)).toEqual({ value, type: 'integer' })
    }
    const refused = new RegExp(`CHECK constraint failed: ${column}_in_range`)
    for (const value of [min - 1, max + 1, min + 0.5, 'two', Buffer.from([1])]) expect(() => { set(column, value) }, String(value)).toThrow(refused)
  })

  it('takes a null as off for three, and never for the grouping, whose off is 0', () => {
    for (const column of COLUMNS.filter((one) => one !== 'day_stop_group_seconds')) {
      set(column, null)
      expect(read(column)).toEqual({ value: null, type: 'null' })
    }
    expect(() => { set('day_stop_group_seconds', null) }).toThrow(/NOT NULL/)
  })
})
