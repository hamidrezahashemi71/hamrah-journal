import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS, GuardSettingsRowSchema, GuardSettingsSchema } from '../../shared/schemas/guard-settings.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { listAllAlerts, recordAlert } from '../repository/alert-events.ts'
import { getGuardSettings, listAllGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0020 against a journal that already holds saved thresholds** (5L-B1), and the four new columns'
 * guarantees held at the table: raw SQL for every CHECK, each named, because a restore inserts rows directly (D-087).
 *
 * 0020 is `ALTER TABLE … ADD COLUMN` four times (`scope-warden`'s ruling: no rebuild). What must hold: every value a
 * row already had is still there, the new columns take his current rules, and the two cross-column rules of the
 * profit lock — written on an added column — really fire.
 *
 * Red-proofs, each run against this file alone (six): a DEFAULT in the migration that differs from
 * `DEFAULT_GUARD_SETTINGS`; `profit_lock_level_within_trigger` left out; `profit_lock_is_both_or_neither` left out; a
 * `typeof` test left out of a range CHECK; a column missing from the repository's list; a default put on the form's
 * own schema — each turned a case below red.
 */
const MIGRATION = '0020_risk_budget.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

describe('0020 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0020-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0019.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  // It was the last until 0021 (5L-B2); `migrate-pyramids` now holds which is last.
  it('is the one after 0019, and the one before 0021', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0019_alert_pushes.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0021_pyramids.sql')
  })

  /** His journal at 0019: thresholds he saved through the form, with a rule switched off and hours set, and an alert. */
  it('keeps every threshold he saved, gives the row his current budget rules, and touches nothing else', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379 }))
    const bare = createAccount(journal, makeAccount({ name: 'never saved' }))
    // Written as the journal at 0019 writes it: six thresholds, by name, since the repository now names ten.
    journal.prepare(
      `INSERT INTO account_guard_settings (account_id, no_stop_seconds, revenge_minutes, max_trades_per_day, allowed_from_minute, allowed_to_minute, drawdown_max_bp, updated_at)
       VALUES (?, 45, NULL, 4, 540, 1260, 250, ?)`,
    ).run(account.id, INSTANT)
    recordAlert(journal, {
      id: testId('alert'), account_id: account.id, rule: 'R3', level: 2, subject: 'POSITION:386788801', step: 0, broker_day: '2026-10-09',
      broker_time: '2026-10-09T11:46:38', day: '2026-10-09', occurred_at: '2026-10-09T12:16:38+03:30', measured: { symbol: 'XAUUSD', seconds_without_stop: 60 },
    })
    const before = { accounts: listAccounts(journal), alerts: listAllAlerts(journal) }

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    // Raw SQL: the repository now names 0021's column too, which a journal at 0020 does not have yet.
    expect(journal.prepare('SELECT * FROM account_guard_settings').all()).toEqual([{
      account_id: account.id, no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540,
      allowed_to_minute: 1_260, drawdown_max_bp: 250, budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100, rollover_minute: null,
      updated_at: INSTANT,
    }])
    expect({ accounts: listAccounts(journal), alerts: listAllAlerts(journal) }).toEqual(before)
    // No row was written for the account that never saved: it still reads the code's defaults (held on a current journal below).
    expect(journal.prepare('SELECT COUNT(*) AS rows FROM account_guard_settings WHERE account_id = ?').get(bare.id)).toEqual({ rows: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })

  /** One number, two places: what 0020 back-fills is what an account with no row is guarded by. */
  it('back-fills exactly the defaults the code holds', () => {
    const account = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(account.id, INSTANT)
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    migrateDeliberately(journal, scratch)
    const row = journal.prepare('SELECT budget_bp, lock_trigger_bp, lock_level_bp, rollover_minute FROM account_guard_settings WHERE account_id = ?').get(account.id)
    expect(row).toEqual({
      budget_bp: DEFAULT_GUARD_SETTINGS.budget_bp, lock_trigger_bp: DEFAULT_GUARD_SETTINGS.lock_trigger_bp,
      lock_level_bp: DEFAULT_GUARD_SETTINGS.lock_level_bp, rollover_minute: DEFAULT_GUARD_SETTINGS.rollover_minute,
    })
  })
})

describe('the budget’s four columns', () => {
  const settingsRow = (values: Record<string, unknown>): void => {
    const row = { account_id: createAccount(temp.db, makeAccount()).id, ...DEFAULT_GUARD_THRESHOLDS, updated_at: INSTANT, ...values }
    const columns = Object.keys(row)
    temp.db.prepare(`INSERT INTO account_guard_settings (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
  }

  it('round-trips all four, each null as off, and a second save replaces the first', () => {
    const account = createAccount(temp.db, makeAccount())
    const mine = { ...DEFAULT_GUARD_SETTINGS, budget_bp: 150, lock_trigger_bp: 250, lock_level_bp: 125, rollover_minute: 1_439 }
    expect(saveGuardSettings(temp.db, account.id, mine, INSTANT)).toEqual(mine)
    const off = { ...mine, budget_bp: null, lock_trigger_bp: null, lock_level_bp: null, rollover_minute: null }
    expect(saveGuardSettings(temp.db, account.id, off, INSTANT)).toEqual(off)
    // The backup's row also carries the retired `stale_plans` (D-1030), and the two voices (0084), at their defaults.
    expect(listAllGuardSettings(temp.db)).toEqual([{ account_id: account.id, ...off, stale_plans: 'ASK', signal_notice: 0, fill_sound: 1, order_end_sound: 1, updated_at: INSTANT }])
  })

  it('takes midnight as the end of the broker’s day: minute 0 is a time, not "off"', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, rollover_minute: 0 }, INSTANT).rollover_minute).toBe(0)
  })

  it.each([
    ['budget_bp_in_range', { budget_bp: 0 }],
    ['budget_bp_in_range', { budget_bp: 10_001 }],
    // A fraction or a word would pass a bare range check by SQLite's affinity rules; each is refused by its type.
    ['budget_bp_in_range', { budget_bp: 200.5 }],
    ['lock_trigger_bp_in_range', { lock_trigger_bp: 'two' }],
    ['lock_trigger_bp_in_range', { lock_trigger_bp: 10_001 }],
    ['lock_level_bp_in_range', { lock_level_bp: 0 }],
    ['lock_level_bp_in_range', { lock_level_bp: 99.5 }],
    ['profit_lock_is_both_or_neither', { lock_trigger_bp: null }],
    ['profit_lock_is_both_or_neither', { lock_level_bp: null }],
    ['profit_lock_level_within_trigger', { lock_trigger_bp: 100, lock_level_bp: 101 }],
    ['rollover_is_a_minute_of_the_day', { rollover_minute: 1_440 }],
    ['rollover_is_a_minute_of_the_day', { rollover_minute: -1 }],
    ['rollover_is_a_minute_of_the_day', { rollover_minute: 0.5 }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { settingsRow(values) }).toThrow(refusedBy(constraint))
  })

  /** A save after the first is the upsert's UPDATE: the same rules must hold there (`data-integrity-reviewer`, 5L-B1). */
  it('refuses the same rows on an UPDATE of a row that exists', () => {
    const account = createAccount(temp.db, makeAccount())
    saveGuardSettings(temp.db, account.id, DEFAULT_GUARD_SETTINGS, INSTANT)
    const set = (sql: string) => () => temp.db.prepare(`UPDATE account_guard_settings SET ${sql} WHERE account_id = ?`).run(account.id)
    expect(set('lock_level_bp = 999')).toThrow(refusedBy('profit_lock_level_within_trigger'))
    expect(set('lock_trigger_bp = 50')).toThrow(refusedBy('profit_lock_level_within_trigger'))
    expect(set('lock_trigger_bp = NULL')).toThrow(refusedBy('profit_lock_is_both_or_neither'))
    expect(set('budget_bp = 1.5')).toThrow(refusedBy('budget_bp_in_range'))
    expect(getGuardSettings(temp.db, account.id)).toEqual(DEFAULT_GUARD_SETTINGS)
  })

  it('takes a level equal to the trigger, and goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, lock_trigger_bp: 200, lock_level_bp: 200 }, INSTANT)
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(listAllGuardSettings(temp.db)).toEqual([])
  })

  /** The form's schema says what the table says, so a refusal reaches him as a sentence and not a CHECK. */
  it('is refused by the schema for the same pairs the table refuses', () => {
    const refused = (values: Record<string, unknown>) => GuardSettingsSchema.safeParse({ ...DEFAULT_GUARD_SETTINGS, ...values }).success
    expect(refused({ lock_trigger_bp: null })).toBe(false)
    expect(refused({ lock_level_bp: null })).toBe(false)
    expect(refused({ lock_trigger_bp: 100, lock_level_bp: 101 })).toBe(false)
    expect(refused({ lock_trigger_bp: null, lock_level_bp: null })).toBe(true)
  })

  /** A backup taken before 0020 holds rows of six thresholds: each restores as 0020 would have left it. */
  it('reads a stored row from before 0020 with his current budget rules, and refuses a save that leaves a key out', () => {
    const old = { account_id: testId('account'), no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260, drawdown_max_bp: 250, updated_at: INSTANT }
    expect(GuardSettingsRowSchema.parse(old)).toEqual({ ...old, budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100, rollover_minute: null, max_adds: 2, auto_record: 1,
      ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 5_000, news_weight_bp: 5_000,
      prop_open_risk_max_bp: null, prop_floating_loss_max_bp: null, prop_basis: 'balance_sod',
      prop_daily_dd_max_bp: null, prop_daily_dd_basis: 'equity_sod', prop_total_dd_max_bp: null, prop_total_dd_mode: 'static',
      prop_phase: null, prop_target_bp: null, prop_min_trading_days: null,
      strategy_max_dd_r_hundredths: null, survival_safety_hundredths: 150, prop_chance_again: 0, allowed_setups: null,
      end_moods: ['IMPATIENT', 'GREEDY', 'ANGRY'], balance_intraday: null,
      first_touch_warning: DEFAULT_GUARD_SETTINGS.first_touch_warning, missed_urge_minutes: 60,
      plan_min_bp: 10, day_stop_losses: 2, day_stop_group_seconds: 60, week_kill_r_hundredths: 400, // 0097
      executor_enabled: 0, plan_lapse_minutes: 60, stale_plans: 'ASK', // 0077: the lapse minutes, and the retired column a backup carries
      ai_model: 'claude-sonnet-5-5', ai_daily_budget_tokens: 50_000, ai_time_gates: 1,
      stop_atr_sp2l_hundredths: 100, stop_atr_blsh_hundredths: 100, stop_atr_trend_hundredths: 100, entry_far_atr_hundredths: 50,
      identity_text: null, setup_challenge_from: null,
      signal_notice: 0, fill_sound: 1, order_end_sound: 1 }) // 0084, 0090: the voices' defaults — the notice off, the fill's sound and the order's end on
    const partial = Object.fromEntries(Object.entries(DEFAULT_GUARD_SETTINGS).filter(([key]) => key !== 'budget_bp'))
    expect(GuardSettingsSchema.safeParse(partial).success).toBe(false)
  })
})
