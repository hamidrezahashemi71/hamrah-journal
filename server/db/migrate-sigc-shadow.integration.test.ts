import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SignalShadowOutcomeSchema } from '../../shared/schemas/edge-health.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { addShadowOutcome, listAllShadowOutcomes } from '../repository/signal-shadow-outcomes.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0063 on a journal that already exists** (SIG-C-SHADOW, D-951): one new table, nothing else touched; every
 * CHECK by name in raw SQL — a restore inserts rows directly, and the constraint is the guarantee — with the schema refusing
 * each of the same rows, so the two cannot drift apart. And what it goes with: its signal, its account.
 */
const MIGRATION = '0063_sigc_shadow.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const MINUTE = Date.UTC(2026, 10, 9, 10, 30) / 1000

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let signalId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0063-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0062.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  signalId = testId('signal')
  insert('signals', {
    id: signalId, account_id: accountId, symbol: 'XAUUSD', signal_time: MINUTE, broker_day: '2026-11-09', side: 'LONG',
    e1_scaled: 409_664, sl_scaled: 409_202, tp_scaled: 410_588, atr_scaled: 300, price_scale: 100, broker_offset_minutes: 120,
    context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
  })
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const outcomeRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  signal_id: signalId, account_id: accountId, price_scale: 100, day_rule: 'TAKEN', bt_outcome: 'TARGET',
  bt_fill_time: MINUTE + 120, bt_fill_scaled: 409_664, bt_exit_time: MINUTE + 900, bt_exit_scaled: 410_588, bt_leg2_time: MINUTE + 600,
  lots_hundredths: 21, lots2_hundredths: 10, bt_net_minor: 22_044, bt_r_hundredths: 220, start_balance_minor: 1_000_000, computed_at: INSTANT, ...over,
})
const UNFILLED = { bt_outcome: 'UNFILLED', bt_fill_time: null, bt_fill_scaled: null, bt_exit_time: null, bt_exit_scaled: null, bt_leg2_time: null, lots2_hundredths: 0, bt_net_minor: 0, bt_r_hundredths: 0 }
const NO_LEG2 = { bt_leg2_time: null, lots2_hundredths: 0 }

describe('0063 on a journal that already exists', () => {
  it('is the one after 0062', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0062_smb7c.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0062_smb7c.sql')
  })

  it('keeps every account and every table as it was, and starts the new one empty', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT IN ('signal_shadow_outcomes', 'idx_signal_shadow_outcomes_account') AND name NOT LIKE 'sqlite_autoindex_signal_shadow_outcomes%' ORDER BY name").all()
    const before = [listAccounts(journal), tables()]
    apply()
    expect([listAccounts(journal), tables()]).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM signal_shadow_outcomes').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('signal_shadow_outcomes — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it.each([
    ['a target with leg 2 added', {}],
    ['an unfilled limit', UNFILLED],
    ['leg 1 at E1 after the add', { bt_outcome: 'BE', bt_exit_scaled: 409_664, bt_net_minor: -6_012, bt_r_hundredths: -60 }],
    ['a stop with no add, on a capped signal', { ...NO_LEG2, day_rule: 'CAPPED', bt_outcome: 'STOP', bt_exit_scaled: 409_202, bt_net_minor: -10_464, bt_r_hundredths: -105 }],
  ])('takes %s', (_, over) => {
    insert('signal_shadow_outcomes', outcomeRow(over))
    expect(SignalShadowOutcomeSchema.safeParse(outcomeRow(over)).success).toBe(true)
  })

  it.each([
    ['shadow_outcome_scale_is_a_power_of_ten', { price_scale: 3 }],
    ['shadow_outcome_day_rule_is_known', { day_rule: 'SKIPPED' }],
    ['shadow_outcome_is_known', { bt_outcome: 'WIN' }],
    ['shadow_outcome_fill_is_a_minute', { bt_fill_time: MINUTE + 121 }],
    ['shadow_outcome_fill_is_a_price', { bt_fill_scaled: 0 }],
    ['shadow_outcome_exit_is_a_minute', { bt_exit_time: MINUTE + 901 }],
    ['shadow_outcome_exit_is_a_price', { bt_exit_scaled: -1 }],
    ['shadow_outcome_leg2_is_a_minute', { bt_leg2_time: MINUTE + 601 }],
    ['shadow_outcome_lots_is_a_volume', { lots_hundredths: 0 }],
    ['shadow_outcome_lots2_is_a_volume', { lots2_hundredths: -1 }],
    ['shadow_outcome_net_is_money', { bt_net_minor: 0.5 }],
    ['shadow_outcome_r_is_whole', { bt_r_hundredths: 1.5 }],
    ['shadow_outcome_start_is_money', { start_balance_minor: 0 }],
    ['shadow_outcome_computed_at_is_an_instant', { computed_at: 'Saturday' }],
    ['shadow_outcome_figures_go_with_a_fill', { bt_outcome: 'UNFILLED' }],
    ['shadow_outcome_figures_go_with_a_fill', { ...NO_LEG2, bt_exit_time: null }],
    ['shadow_outcome_figures_go_with_a_fill', { ...NO_LEG2, bt_exit_time: MINUTE + 60 }],
    ['shadow_outcome_figures_go_with_a_fill', { ...UNFILLED, bt_net_minor: -1 }],
    ['shadow_outcome_leg2_is_whole', { lots2_hundredths: 0 }],
    ['shadow_outcome_leg2_is_whole', { bt_leg2_time: MINUTE + 960 }],
    ['shadow_outcome_leg2_is_whole', { ...NO_LEG2, bt_outcome: 'BE' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('signal_shadow_outcomes', outcomeRow(over)) }).toThrow(refusedBy(constraint))
    expect(SignalShadowOutcomeSchema.safeParse(outcomeRow(over)).success).toBe(false)
  })

  it('holds one per signal — the repository says the second was not new', () => {
    expect(addShadowOutcome(journal, SignalShadowOutcomeSchema.parse(outcomeRow()))).toBe(true)
    expect(addShadowOutcome(journal, SignalShadowOutcomeSchema.parse(outcomeRow({ computed_at: '2026-11-21T01:30:00+03:30' })))).toBe(false)
    expect(listAllShadowOutcomes(journal).map((row) => row.computed_at)).toEqual([INSTANT])
  })
})

describe('it goes with what it is about', () => {
  beforeEach(apply)

  it('the signal takes it', () => {
    insert('signal_shadow_outcomes', outcomeRow())
    journal.prepare('DELETE FROM signals WHERE id = ?').run(signalId)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM signal_shadow_outcomes').get()).toEqual({ n: 0 })
  })

  it('the account takes it, and nothing is left behind', () => {
    insert('signal_shadow_outcomes', outcomeRow())
    migrateDeliberately(journal) // the delete counts what every later migration holds (0082's lesson_tags, D-1084)
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(journal.prepare('SELECT COUNT(*) AS n FROM signal_shadow_outcomes').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
