import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { VOICE_DEFAULTS } from '../../shared/schemas/voice-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { getVoices } from '../repository/guard-settings.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0090 on a journal that already exists** (ORDER-END-1 part 2, D-1138; data-integrity-reviewer: SAFE WITH NOTES on
 * the DDL): one switch on `account_guard_settings`, `order_end_sound` (1, on), added with a constant default — every existing
 * row kept exactly, his other two voices untouched, the new one reading its default; no rebuild. Its CHECK is 0084's switch:
 * INTEGER affinity lands `'1'`, `'1.0'` and `' 1'` as the integer 1; 2, -1, 0.5, `'on'` and a blob are refused, NULL by NOT
 * NULL. The table's DEFAULT is `VOICE_DEFAULTS.order_end_sound` — one default, two places, held equal here.
 */
const MIGRATION = '0090_order_end.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let saved: string
let unsaved: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0090-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0089.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  saved = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  unsaved = createAccount(journal, makeAccount({ name: 'FeneFX' })).id
  // Written by hand: `saveGuardSettings` names every column of today's, and this journal stops before 0097's four.
  journal.prepare('INSERT INTO account_guard_settings (account_id, auto_record, executor_enabled, max_trades_per_day, updated_at) VALUES (?, 0, 1, 3, ?)').run(saved, '2026-12-04T09:00:00+03:30')
  // His two voices of 0084, both away from their defaults: the signals' notice on, the fill's sound off.
  journal.prepare('UPDATE account_guard_settings SET signal_notice = 1, fill_sound = 0 WHERE account_id = ?').run(saved)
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
const set = (value: unknown): void => {
  journal.prepare('UPDATE account_guard_settings SET order_end_sound = @value WHERE account_id = @id').run({ value, id: saved })
}
const read = (): { readonly value: unknown; readonly type: unknown } =>
  journal.prepare('SELECT order_end_sound AS value, typeof(order_end_sound) AS type FROM account_guard_settings WHERE account_id = ?').get(saved) as { value: unknown; type: unknown }

describe('0090 on a journal that already exists', () => {
  it('is the one after 0089', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0089_chart1.sql')
  })

  it('keeps every row exactly, his two voices as he left them, and adds the order’s end at its default — on', () => {
    const before = rows()
    expect(before).toHaveLength(1)
    apply()
    expect(rows()).toEqual(before.map((row) => ({ ...row, order_end_sound: 1 })))
    expect(read()).toEqual({ value: 1, type: 'integer' })
    expect(getVoices(journal, saved)).toEqual({ signal_notice: 1, fill_sound: 0, order_end_sound: 1 })
    expect(journal.prepare('SELECT auto_record, executor_enabled, max_trades_per_day FROM account_guard_settings WHERE account_id = ?').get(saved)).toEqual({ auto_record: 0, executor_enabled: 1, max_trades_per_day: 3 })
    // An account with no row reads every default, and nothing is written for it.
    expect(getVoices(journal, unsaved)).toEqual(VOICE_DEFAULTS)
    expect(rows()).toHaveLength(1)
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })

  it('writes the table’s DEFAULT as `VOICE_DEFAULTS.order_end_sound` — one default, two places', () => {
    apply()
    const columns = journal.prepare('PRAGMA table_info(account_guard_settings)').all() as { name: string; dflt_value: string | null; notnull: number }[]
    const column = columns.find((one) => one.name === 'order_end_sound')
    expect([Number(column?.dflt_value), column?.notnull]).toEqual([VOICE_DEFAULTS.order_end_sound, 1])
  })

  it('takes 0 and 1, and lands \'1\', \'1.0\' and \' 1\' as the integer 1 — the column’s affinity, before the CHECK', () => {
    apply()
    for (const value of [0, 1]) {
      set(value)
      expect(read()).toEqual({ value, type: 'integer' })
    }
    for (const text of ['1', '1.0', ' 1']) {
      set(text)
      expect(read(), JSON.stringify(text)).toEqual({ value: 1, type: 'integer' })
    }
  })

  it('refuses what is no switch by its named CHECK, and NULL by NOT NULL', () => {
    apply()
    for (const value of [2, -1, 0.5, 'on', Buffer.from([1])]) expect(() => { set(value) }, String(value)).toThrow(/guard_order_end_sound_is_a_switch/)
    expect(() => { set(null) }).toThrow(/NOT NULL/)
  })
})
