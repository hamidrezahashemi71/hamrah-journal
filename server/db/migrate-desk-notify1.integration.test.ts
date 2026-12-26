import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { VOICE_DEFAULTS } from '../../shared/schemas/voice-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0084 on a journal that already exists** (DESK-NOTIFY-1, D-1097): two switches on `account_guard_settings`,
 * `signal_notice` (0, off) and `fill_sound` (1, on), added with constant defaults — every existing row kept exactly and
 * reading the defaults; no rebuild. Each CHECK is 0044's switch: INTEGER affinity lands `'1'`, `'1.0'` and `' 1'` as the
 * integer 1 before the CHECK runs (data-integrity-reviewer's MAJOR on the plan: "refuses '1'" could never pass); 2, -1,
 * 0.5, `'on'` and a blob are refused, NULL by NOT NULL. The table's DEFAULTs are `VOICE_DEFAULTS` — one default, two
 * places, held equal here (0044's pattern).
 *
 * Red-proofed against this file alone: `fill_sound`'s DEFAULT written 0 (the two places disagree).
 */
const MIGRATION = '0084_desk_notify1.sql'
/** 0084's two voices at their defaults — `VOICE_DEFAULTS` less what later migrations added. */
const AT_0084 = { signal_notice: VOICE_DEFAULTS.signal_notice, fill_sound: VOICE_DEFAULTS.fill_sound }
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let saved: string
let unsaved: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0084-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0083.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  saved = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  unsaved = createAccount(journal, makeAccount({ name: 'FeneFX' })).id
  // His saved rules on one account: the recording off, the executor on, a day's limit — none of them a default.
  // Written by hand: `saveGuardSettings` names every column of today's, and this journal stops before 0097's four.
  journal.prepare('INSERT INTO account_guard_settings (account_id, auto_record, executor_enabled, max_trades_per_day, updated_at) VALUES (?, 0, 1, 3, ?)').run(saved, '2026-11-24T09:00:00+03:30')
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
const set = (column: string, value: unknown): void => {
  journal.prepare(`UPDATE account_guard_settings SET ${column} = @value WHERE account_id = @id`).run({ value, id: saved })
}
const read = (column: string): { readonly value: unknown; readonly type: unknown } =>
  journal.prepare(`SELECT ${column} AS value, typeof(${column}) AS type FROM account_guard_settings WHERE account_id = ?`).get(saved) as { value: unknown; type: unknown }

describe('0084 on a journal that already exists', () => {
  it('is the one after 0083', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0083_exec_cancel1.sql')
  })

  it('keeps every row exactly and adds the two voices at their defaults — the notice off, the fill’s sound on', () => {
    const before = rows()
    expect(before).toHaveLength(1)
    apply()
    expect(rows()).toEqual(before.map((row) => ({ ...row, signal_notice: 0, fill_sound: 1 })))
    expect([read('signal_notice').type, read('fill_sound').type]).toEqual(['integer', 'integer'])
    expect(journal.prepare('SELECT auto_record, executor_enabled, max_trades_per_day FROM account_guard_settings WHERE account_id = ?').get(saved)).toEqual({ auto_record: 0, executor_enabled: 1, max_trades_per_day: 3 })
    // Read by hand: a journal stopped at 0084 has 0084's two voices, not every voice `getVoices` names now (0090 added a third;
    // data-integrity-reviewer's M1 on ORDER-END-1 part 2).
    expect(journal.prepare('SELECT signal_notice, fill_sound FROM account_guard_settings WHERE account_id = ?').get(saved)).toEqual(AT_0084)
    // An account with no row has nothing written for it — it reads `VOICE_DEFAULTS`.
    expect(journal.prepare('SELECT COUNT(*) AS n FROM account_guard_settings WHERE account_id = ?').get(unsaved)).toEqual({ n: 0 })
    expect(rows()).toHaveLength(1)
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })

  it('writes the table’s DEFAULTs as `VOICE_DEFAULTS` — one default, two places', () => {
    apply()
    const columns = journal.prepare('PRAGMA table_info(account_guard_settings)').all() as { name: string; dflt_value: string | null; notnull: number }[]
    const of = (name: string) => columns.find((column) => column.name === name)
    expect({ signal_notice: Number(of('signal_notice')?.dflt_value), fill_sound: Number(of('fill_sound')?.dflt_value) }).toEqual(AT_0084)
    expect([of('signal_notice')?.notnull, of('fill_sound')?.notnull]).toEqual([1, 1])
  })

  it('takes 0 and 1, and lands \'1\', \'1.0\' and \' 1\' as the integer 1 — the column’s affinity, before the CHECK', () => {
    apply()
    for (const column of ['signal_notice', 'fill_sound']) {
      for (const value of [0, 1]) {
        set(column, value)
        expect(read(column)).toEqual({ value, type: 'integer' })
      }
      for (const text of ['1', '1.0', ' 1']) {
        set(column, text)
        expect(read(column), `${column} ← ${JSON.stringify(text)}`).toEqual({ value: 1, type: 'integer' })
      }
    }
  })

  it('refuses what is no switch by its named CHECK, and NULL by NOT NULL', () => {
    apply()
    for (const [column, rule] of [['signal_notice', /guard_signal_notice_is_a_switch/], ['fill_sound', /guard_fill_sound_is_a_switch/]] as const) {
      for (const value of [2, -1, 0.5, 'on', Buffer.from([1])]) expect(() => { set(column, value) }, `${column} ← ${String(value)}`).toThrow(rule)
      expect(() => { set(column, null) }).toThrow(/NOT NULL/)
    }
  })
})
