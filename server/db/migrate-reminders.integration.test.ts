import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0035 against a journal that already exists, and its four tables held at the table** (FIELD-1C,
 * D-583…D-590): raw SQL for every CHECK, because a restore inserts rows directly; one open reminder per card; and
 * every cascade — a reminder with its card, a skip with its alert, a mute with its account.
 */
const MIGRATION = '0035_reminders_telegram_hygiene.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0035-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0034.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (db: Db, table: string): number => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

const reminderRow = (cardId: string, over: Record<string, unknown> = {}) => ({
  id: testId('rem'), card_id: cardId, due_at: '2026-10-18T15:00:00+03:30', repeat: 'none', channel_browser: 1, channel_telegram: 1,
  status: 'pending', snoozed_until: null, fired_at: null, late: 0, telegram_state: null, telegram_attempts: 0, telegram_next_at: null,
  created_at: INSTANT, updated_at: INSTANT, ...over,
})
const alertRow = (accountId: string) => ({
  id: testId('alert'), account_id: accountId, rule: 'R13a', level: 2, subject: '', step: 0, broker_day: '2026-10-18',
  broker_time: '2026-10-18T12:00:00', day: '2026-10-18', occurred_at: INSTANT, measured: '{}',
})

describe('0035 on a journal that already exists', () => {
  // "And the last" moved to 0036's own test when 0036 arrived (FIELD-1D).
  it('is the one after 0034', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0034_position_level_moves.sql')
    expect(all).toContain(MIGRATION)
  })

  it('keeps every account and card, and starts its four tables empty', () => {
    const account = createAccount(journal, makeAccount())
    insertCardBefore0036(journal, makeCard(account.id, { kind: 'NOTE', timeframe: null }))
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM cards ORDER BY id').all()]
    const before = everything()
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
    expect(everything()).toEqual(before)
    for (const table of ['reminders', 'telegram_prefs', 'telegram_skips', 'telegram_mutes_today']) expect(count(journal, table)).toBe(0)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('reminders, at the table', () => {
  const card = (): string => {
    const account = createAccount(temp.db, makeAccount())
    return createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null }), { by: 'owner' }).id
  }
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, 'reminders', reminderRow(card(), over))
  }

  it.each([
    ['a pending one, both channels', {}],
    ['a browser-only one stamped in UTC', { channel_telegram: 0, due_at: '2026-10-18T11:30:00Z' }],
    ['a fired one with its Telegram send out', { status: 'fired', fired_at: INSTANT, telegram_state: 'pending', telegram_attempts: 1, telegram_next_at: INSTANT }],
    ['a late one whose Telegram send went', { status: 'fired', fired_at: INSTANT, telegram_state: 'sent', telegram_attempts: 1, late: 1 }],
    ['a snoozed one with its time', { status: 'snoozed', snoozed_until: INSTANT, fired_at: INSTANT }],
    ['a failed Telegram with no try (not configured)', { status: 'fired', fired_at: INSTANT, telegram_state: 'failed' }],
    ['a repeating one on weekdays', { repeat: 'weekdays' }],
  ])('takes %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['reminder_id_is_an_id', { id: 'short' }],
    ['reminder_due_at_is_an_instant', { due_at: '2026-10-18T15:00:00' }],
    ['reminder_repeat_is_known', { repeat: 'weekly' }],
    ['reminder_browser_is_a_flag', { channel_browser: 2 }],
    ['reminder_status_is_known', { status: 'late' }],
    ['reminder_late_is_a_flag', { late: 2 }],
    ['reminder_telegram_state_is_known', { telegram_state: 'skipped' }],
    ['reminder_telegram_attempts_are_at_most_two', { telegram_attempts: 3 }],
    ['reminder_has_a_channel', { channel_browser: 0, channel_telegram: 0 }],
    ['reminder_snooze_has_its_time', { status: 'snoozed' }],
    ['reminder_snooze_has_its_time', { snoozed_until: INSTANT }],
    ['reminder_fired_has_its_time', { status: 'fired' }],
    ['reminder_telegram_only_on_its_channel', { channel_telegram: 0, telegram_state: 'sent', telegram_attempts: 1 }],
    ['reminder_telegram_state_has_its_facts', { telegram_state: 'pending' }],
    ['reminder_telegram_state_has_its_facts', { telegram_state: 'sent' }],
    ['reminder_telegram_state_has_its_facts', { telegram_attempts: 1 }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('holds one open reminder per card — and any number of done ones beside it', () => {
    const cardId = card()
    insert(temp.db, 'reminders', reminderRow(cardId, { status: 'done' }))
    insert(temp.db, 'reminders', reminderRow(cardId, { status: 'done' }))
    insert(temp.db, 'reminders', reminderRow(cardId))
    expect(() => { insert(temp.db, 'reminders', reminderRow(cardId, { status: 'fired', fired_at: INSTANT })) }).toThrow(/UNIQUE constraint failed/)
    expect(count(temp.db, 'reminders')).toBe(3)
  })

  it('goes with its card, and with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    const first = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null }), { by: 'owner' })
    const second = createCard(temp.db, makeCard(account.id, { kind: 'NOTE', timeframe: null }), { by: 'owner' })
    insert(temp.db, 'reminders', reminderRow(first.id))
    insert(temp.db, 'reminders', reminderRow(second.id))
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(first.id)
    expect(count(temp.db, 'reminders')).toBe(1)
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(count(temp.db, 'reminders')).toBe(0)
  })
})

describe('telegram_prefs, telegram_skips and telegram_mutes_today, at the table', () => {
  const prefs = (over: Record<string, unknown>) => ({ id: 1, muted_rules: '["R13a"]', repeat_minutes: 30, updated_at: INSTANT, ...over })

  it('takes one prefs row and refuses a second, a non-array and a window out of range', () => {
    insert(temp.db, 'telegram_prefs', prefs({}))
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ id: 2 })) }).toThrow(refusedBy('telegram_prefs_is_one_row'))
    temp.db.prepare('DELETE FROM telegram_prefs').run()
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ muted_rules: '{"R1":true}' })) }).toThrow(refusedBy('telegram_prefs_muted_is_an_array'))
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ muted_rules: 'R1' })) }).toThrow(refusedBy('telegram_prefs_muted_is_an_array'))
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ repeat_minutes: 1441 })) }).toThrow(refusedBy('telegram_prefs_repeat_is_a_window'))
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ repeat_minutes: -1 })) }).toThrow(refusedBy('telegram_prefs_repeat_is_a_window'))
    expect(() => { insert(temp.db, 'telegram_prefs', prefs({ repeat_minutes: 0 })) }).not.toThrow()
  })

  it('refuses a skip of an unknown reason, and takes it away with its alert', () => {
    const account = createAccount(temp.db, makeAccount())
    const alert = alertRow(account.id)
    insert(temp.db, 'alert_events', alert)
    expect(() => { insert(temp.db, 'telegram_skips', { alert_id: alert.id, reason: 'quiet', skipped_at: INSTANT }) }).toThrow(refusedBy('telegram_skip_reason_is_known'))
    insert(temp.db, 'telegram_skips', { alert_id: alert.id, reason: 'repeat', skipped_at: INSTANT })
    temp.db.prepare('DELETE FROM alert_events WHERE id = ?').run(alert.id)
    expect(count(temp.db, 'telegram_skips')).toBe(0)
  })

  it('keeps a mute once per day, rule and subject, refuses a bad day, and takes it away with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    const mute = { account_id: account.id, broker_day: '2026-10-18', rule: 'R13a', subject: '', muted_at: INSTANT }
    insert(temp.db, 'telegram_mutes_today', mute)
    expect(() => { insert(temp.db, 'telegram_mutes_today', mute) }).toThrow(/UNIQUE constraint failed/)
    expect(() => { insert(temp.db, 'telegram_mutes_today', { ...mute, broker_day: '2026-02-30' }) }).toThrow(refusedBy('mute_broker_day_is_a_date'))
    expect(() => { insert(temp.db, 'telegram_mutes_today', { ...mute, rule: 'X1' }) }).toThrow(refusedBy('mute_rule_is_a_rule'))
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(count(temp.db, 'telegram_mutes_today')).toBe(0)
  })
})
