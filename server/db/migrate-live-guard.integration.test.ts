import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { countAlerts, listAlertsOfBrokerDay, listAlertsOfDay, recordAlert } from '../repository/alert-events.ts'
import { getGuardSettings, listAllGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { cardBefore0023, INSTANT, makeAccount, makeCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0018 against a journal that already has accounts and cards in it** (5L-A), and the two tables' own
 * guarantees held at the table: raw SQL for every CHECK, because the constraint is the guarantee and the Zod schema
 * only the first message (D-087) — a restore inserts rows directly. Every constraint is named, so `refusedBy` says
 * which one fired.
 */
const MIGRATION = '0018_live_guard.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0018-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0017.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

const alertOf = (accountId: string, overrides: Record<string, unknown> = {}) => ({
  id: testId('alert'), account_id: accountId, rule: 'R3', level: 2 as const, subject: 'POSITION:386788801', step: 0,
  broker_day: '2026-10-12', broker_time: '2026-10-12T11:46:38', day: '2026-10-12', occurred_at: '2026-10-12T12:16:38+03:30',
  measured: { symbol: 'XAUUSD', seconds_without_stop: 60 },
  ...overrides,
})

describe('0018 on a journal that already exists', () => {
  // It was the last until 0019 (5L-A-2); `migrate-alert-pushes` now holds which is last.
  it('is the one after 0017, and the one before 0019', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0017_trade_stops.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0019_alert_pushes.sql')
  })

  /** His journal at 0017: two accounts, cards under both. 0018 alters no table, so every row must read back the same. */
  it('keeps every account and every card exactly as they were, and starts both new tables empty', () => {
    const alpari = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379, daily_loss_max_bp: 300 }))
    const old = createAccount(journal, makeAccount({ name: 'Alpari-MT5-Demo-53080421', mt5_account_number: 53_080_421 }))
    // Raw SQL, without 0021's two columns or 0023's five: the repository names them, and a journal at 0017 has none yet.
    for (const card of [makeTradeCard(alpari.id, { mt5_ticket: 'DEAL:341997839' }), makeCard(old.id)]) {
      const row = Object.fromEntries(Object.entries(cardBefore0023(card)).filter(([column]) => column !== 'pyramid_id' && column !== 'leg_index'))
      const columns = Object.keys(row)
      journal.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
    }
    const allCards = (): unknown[] => journal.prepare('SELECT * FROM cards ORDER BY id').all()
    const accounts = listAccounts(journal)
    const cards = allCards()
    expect(cards).toHaveLength(2)

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(listAccounts(journal)).toEqual(accounts)
    expect(allCards()).toEqual(cards)
    // Raw SQL: the repository now names 0020's columns too, which a journal at 0018 does not have yet.
    expect(journal.prepare('SELECT * FROM account_guard_settings').all()).toEqual([])
    expect(countAlerts(journal, alpari.id)).toBe(0)
    // An account that never saved the form is guarded by his current rules — from the code, not from a seeded row.
    // Read on a journal at the latest migration, which is the only one the repository reads.
    expect(getGuardSettings(temp.db, createAccount(temp.db, makeAccount()).id)).toEqual(DEFAULT_GUARD_SETTINGS)
    expect(listAllGuardSettings(temp.db)).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('account_guard_settings', () => {
  const settingsRow = (values: Record<string, unknown>): void => {
    const row = { account_id: createAccount(temp.db, makeAccount()).id, ...DEFAULT_GUARD_THRESHOLDS, updated_at: INSTANT, ...values }
    const columns = Object.keys(row)
    temp.db.prepare(`INSERT INTO account_guard_settings (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
  }

  it('round-trips every threshold, a null as off, and a second save replaces the first', () => {
    const account = createAccount(temp.db, makeAccount())
    const mine = { ...DEFAULT_GUARD_SETTINGS, no_stop_seconds: 45, revenge_minutes: 20, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250 }
    expect(saveGuardSettings(temp.db, account.id, mine, INSTANT)).toEqual(mine)
    const off = { ...mine, no_stop_seconds: null, max_trades_per_day: null, allowed_from_minute: null, allowed_to_minute: null }
    expect(saveGuardSettings(temp.db, account.id, off, INSTANT)).toEqual(off)
    // The backup's row also carries the retired `stale_plans` (D-1030), at the table's DEFAULT.
    // The backup's row: the retired `stale_plans` and the two voices (0084) ride in it at their defaults.
    expect(listAllGuardSettings(temp.db)).toEqual([{ account_id: account.id, ...off, stale_plans: 'ASK', signal_notice: 0, fill_sound: 1, order_end_sound: 1, updated_at: INSTANT }])
  })

  it.each([
    ['no_stop_seconds_in_range', { no_stop_seconds: 0 }],
    ['no_stop_seconds_in_range', { no_stop_seconds: 3_601 }],
    // A fraction or a word would pass a bare range check by SQLite's affinity rules; each is refused by its type.
    ['no_stop_seconds_in_range', { no_stop_seconds: 45.5 }],
    ['revenge_minutes_in_range', { revenge_minutes: 'soon' }],
    ['drawdown_max_bp_in_range', { drawdown_max_bp: 300.5 }],
    ['revenge_minutes_in_range', { revenge_minutes: 0 }],
    ['max_trades_per_day_in_range', { max_trades_per_day: 0 }],
    ['allowed_from_is_a_minute_of_the_day', { allowed_from_minute: 1_440, allowed_to_minute: 60 }],
    ['allowed_to_is_a_minute_of_the_day', { allowed_from_minute: 60, allowed_to_minute: -1 }],
    ['allowed_hours_are_both_or_neither', { allowed_from_minute: 540 }],
    ['allowed_hours_are_both_or_neither', { allowed_to_minute: 540 }],
    ['allowed_hours_are_a_window', { allowed_from_minute: 540, allowed_to_minute: 540 }],
    ['drawdown_max_bp_in_range', { drawdown_max_bp: 10_001 }],
    ['guard_settings_updated_at_is_an_instant', { updated_at: '2026-10-12 12:00:00' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { settingsRow(values) }).toThrow(refusedBy(constraint))
  })

  it('takes a window across midnight, and goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 1_320, allowed_to_minute: 120 }, INSTANT)
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  it('refuses settings for an account that does not exist', () => {
    expect(() => saveGuardSettings(temp.db, testId('ghost'), DEFAULT_GUARD_SETTINGS, INSTANT)).toThrow(/FOREIGN KEY/)
  })
})

describe('alert_events', () => {
  const rawAlert = (values: Record<string, unknown>): void => {
    const row = { ...alertOf(createAccount(temp.db, makeAccount()).id), measured: '{"seconds_without_stop":60}', ...values }
    const columns = Object.keys(row)
    temp.db.prepare(`INSERT INTO alert_events (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
  }

  it('stores an alert with its figures and reads it back, by his day and by the broker’s', () => {
    const account = createAccount(temp.db, makeAccount())
    // Fired at broker 23:50 on 10-12 — already his 10-13, at 00:20.
    const late = alertOf(account.id, { rule: 'R1', subject: '', step: 50, level: 1, broker_time: '2026-10-12T23:50:00', day: '2026-10-13', occurred_at: '2026-10-13T00:20:00+03:30', measured: { day_pnl_minor: -10_000, limit_minor: 20_000 } })
    const noon = alertOf(account.id)
    expect(recordAlert(temp.db, late)).toBe(true)
    expect(recordAlert(temp.db, noon)).toBe(true)
    expect(listAlertsOfBrokerDay(temp.db, account.id, '2026-10-12')).toEqual([noon, late])
    expect(listAlertsOfDay(temp.db, account.id, '2026-10-12')).toEqual([noon])
    expect(listAlertsOfDay(temp.db, account.id, '2026-10-13')).toEqual([late])
  })

  /** The UNIQUE key is the no-duplicate rule: the guard re-derives the same alert after a reconnect or a restart. */
  it('writes one row for one rule, subject and step on a broker day, however often it is recorded', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(recordAlert(temp.db, alertOf(account.id))).toBe(true)
    expect(recordAlert(temp.db, alertOf(account.id))).toBe(false)
    expect(recordAlert(temp.db, alertOf(account.id, { step: 1 }))).toBe(true)
    expect(recordAlert(temp.db, alertOf(account.id, { broker_day: '2026-10-13' }))).toBe(true)
    expect(recordAlert(temp.db, alertOf(createAccount(temp.db, makeAccount()).id))).toBe(true)
    expect(countAlerts(temp.db, account.id)).toBe(3)
  })

  it('refuses a figure that is not a whole number before it reaches the table', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => recordAlert(temp.db, alertOf(account.id, { measured: { risk_minor: 190.5 } }))).toThrow()
    expect(countAlerts(temp.db, account.id)).toBe(0)
  })

  it.each([
    ['alert_rule_is_a_rule_id', { rule: 'daily-loss' }],
    ['alert_rule_is_a_rule_id', { rule: 'R' }],
    ['alert_rule_is_a_rule_id', { rule: 'R1; --' }],
    ['alert_level_is_known', { level: 4 }],
    ['alert_level_is_known', { level: 0 }],
    ['alert_step_is_not_negative', { step: -1 }],
    ['alert_step_is_not_negative', { step: 'first' }],
    ['alert_step_is_not_negative', { step: 1.5 }],
    ['alert_broker_day_is_a_day', { broker_day: '2026-10-9' }],
    ['alert_broker_time_has_no_offset', { broker_time: '2026-10-12T11:46:38+03:00' }],
    ['alert_day_is_a_day', { day: '12/10/2026' }],
    ['alert_occurred_at_is_an_instant', { occurred_at: '2026-10-12T12:16:38' }],
    ['alert_measured_is_a_json_object', { measured: 'sixty seconds' }],
    ['alert_measured_is_a_json_object', { measured: '[60]' }],
    ['alert_subject_is_short', { subject: 'x'.repeat(201) }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { rawAlert(values) }).toThrow(refusedBy(constraint))
  })

  it('goes with its account, and leaves another account’s alerts alone', () => {
    const mine = createAccount(temp.db, makeAccount())
    const other = createAccount(temp.db, makeAccount())
    recordAlert(temp.db, alertOf(mine.id))
    recordAlert(temp.db, alertOf(other.id))
    deleteAccount(temp.db, temp.mediaRoot, mine.id)
    expect(countAlerts(temp.db, mine.id)).toBe(0)
    expect(countAlerts(temp.db, other.id)).toBe(1)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses an alert for an account that does not exist', () => {
    expect(() => recordAlert(temp.db, alertOf(testId('ghost')))).toThrow(/FOREIGN KEY/)
  })
})
