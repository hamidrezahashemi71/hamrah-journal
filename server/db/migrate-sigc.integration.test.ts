import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EdgeHealthSchema, SignalReconciliationSchema } from '../../shared/schemas/edge-health.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { addEdgeHealth, latestEdgeHealth } from '../repository/edge-health.ts'
import { addReconciliation, reconciliationsOfTrades } from '../repository/signal-reconciliations.ts'
import { insertCardBefore0057 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0056 on a journal that already exists** (SIG-C, D-886 … D-889), and its two tables' guarantees held at the
 * table: raw SQL for every CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the
 * schema refusing each of the same rows, so the two can never drift apart. And the cascades: the account takes both,
 * the trade's permanent delete takes its reconciliation, the bin keeps it.
 */
const MIGRATION = '0056_sigc.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let signalId: string
let tradeId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

/** 0056 and every migration after it: the bin's reads are today's repository, which names 0057's columns (LIVE-1). */
const applyToToday = (): void => {
  apply()
  const after = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file > MIGRATION).sort()
  for (const file of after) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  expect(migrateDeliberately(journal, scratch)).toEqual(after)
}

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0056-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0055.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // the trade card names XAUUSD: the account needs its definition (0027)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  signalId = testId('signal')
  insert('signals', {
    id: signalId, account_id: accountId, symbol: 'XAUUSD', signal_time: MINUTE, broker_day: '2026-10-09', side: 'LONG',
    e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 180,
    context_in_force: 'UP', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT,
  })
  tradeId = insertCardBefore0057(journal, makeTradeCard(accountId)).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const MINUTE = Date.UTC(2026, 9, 9, 10, 51) / 1000
const HOURS = [{ hour: 10, trades: 1, sum_r_hundredths: 220, net_minor: 22_044 }, { hour: 11, trades: 1, sum_r_hundredths: -103, net_minor: -11_471 }]
const edgeRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('edge'), account_id: accountId, symbol: 'XAUUSD', period_from: '2026-08-05', period_to: '2026-10-30', days: 60, trend_days: 11,
  trades: 2, sum_r_hundredths: 117, net_minor: 10_573, start_balance_minor: 1_000_000, max_dd_bp: 112, max_dd_minor: 11_471,
  by_hour: JSON.stringify(HOURS), price_scale: 1000, computed_at: INSTANT, ...over,
})
const asCode = (row: Record<string, unknown>): Record<string, unknown> => ({ ...row, by_hour: JSON.parse(String(row.by_hour)) as unknown })
const reconciliationRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  signal_id: signalId, account_id: accountId, trade_card_id: tradeId, price_scale: 1000, bt_outcome: 'TARGET',
  bt_fill_time: MINUTE + 180, bt_fill_scaled: 4_161_815, bt_exit_time: MINUTE + 900, bt_exit_scaled: 4_174_954,
  real_fill_time: MINUTE + 200, real_fill_scaled: 4_162_000, real_exit_time: MINUTE + 1_000, real_exit_scaled: 4_173_000,
  volume_lots_hundredths: 20, real_r_hundredths: 167, bt_r_hundredths: 200, gap_r_hundredths: -33,
  real_net_minor: 21_000, bt_net_minor: 25_550, gap_minor: -4_550, reconciled_at: INSTANT, ...over,
})

describe('0056 on a journal that already exists', () => {
  it('is the one after 0055', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0055_sim4.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0055_sim4.sql')
  })

  it('keeps every account and every table as it was, and starts both tables empty', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT IN ('edge_health', 'signal_reconciliations', 'idx_signal_reconciliations_account') AND name NOT LIKE 'sqlite_autoindex_edge_health%' AND name NOT LIKE 'sqlite_autoindex_signal_reconciliations%' ORDER BY name").all()
    const before = [listAccounts(journal), tables()]
    apply()
    expect([listAccounts(journal), tables()]).toEqual(before)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM edge_health) AS e, (SELECT COUNT(*) FROM signal_reconciliations) AS r').get()).toEqual({ e: 0, r: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('edge_health — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row, and a week that took nothing', () => {
    insert('edge_health', edgeRow())
    insert('edge_health', edgeRow({ id: testId('none'), period_to: '2026-10-23', trades: 0, sum_r_hundredths: 0, net_minor: 0, max_dd_bp: 0, max_dd_minor: 0, by_hour: '[]' }))
    expect(EdgeHealthSchema.safeParse(asCode(edgeRow())).success).toBe(true)
  })

  it.each([
    ['edge_health_id_is_an_id', { id: 'short' }],
    ['edge_health_symbol_is_a_symbol', { symbol: '' }],
    ['edge_health_from_is_a_day', { period_from: '2026-13-01' }],
    ['edge_health_to_is_a_day', { period_to: '30 Oct' }],
    ['edge_health_days_is_a_count', { days: 0 }],
    ['edge_health_trend_days_is_a_count', { trend_days: 61 }],
    ['edge_health_trades_is_a_count', { trades: -1 }],
    ['edge_health_r_is_whole', { sum_r_hundredths: 1.5 }],
    ['edge_health_net_is_money', { net_minor: 0.5 }],
    ['edge_health_start_is_money', { start_balance_minor: 0 }],
    ['edge_health_dd_is_a_share', { max_dd_bp: 10_001 }],
    ['edge_health_dd_is_money', { max_dd_minor: -1 }],
    ['edge_health_by_hour_is_a_list', { by_hour: '{"hour":10}' }],
    ['edge_health_scale_is_a_power_of_ten', { price_scale: 256 }],
    ['edge_health_computed_at_is_an_instant', { computed_at: 'Saturday' }],
    ['edge_health_period_runs_forward', { period_from: '2026-10-31' }],
    ['edge_health_no_trade_no_figures', { trades: 0 }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('edge_health', edgeRow(over)) }).toThrow(refusedBy(constraint))
    expect(EdgeHealthSchema.safeParse(asCode(edgeRow(over))).success).toBe(false)
  })

  it('refuses, in the schema, hours that do not add up to the run — which no CHECK can reach', () => {
    expect(EdgeHealthSchema.safeParse(asCode(edgeRow({ by_hour: JSON.stringify([HOURS[0]]) }))).success).toBe(false)
    expect(EdgeHealthSchema.safeParse(asCode(edgeRow({ by_hour: JSON.stringify([HOURS[1], HOURS[0]]) }))).success).toBe(false)
  })

  it('holds one run a week — the repository says the second was not new', () => {
    expect(addEdgeHealth(journal, EdgeHealthSchema.parse(asCode(edgeRow())))).toBe(true)
    expect(addEdgeHealth(journal, EdgeHealthSchema.parse(asCode(edgeRow({ id: testId('again'), computed_at: '2026-11-02T08:00:00+03:30' }))))).toBe(false)
    expect(() => { insert('edge_health', edgeRow({ id: testId('raw') })) }).toThrow(/UNIQUE constraint failed/)
    expect(latestEdgeHealth(journal, accountId, 'XAUUSD')?.computed_at).toBe(INSTANT)
  })
})

describe('signal_reconciliations — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row, and an unfilled backtest with no figures', () => {
    insert('signal_reconciliations', reconciliationRow())
    expect(SignalReconciliationSchema.safeParse(reconciliationRow()).success).toBe(true)
    const unfilled = { bt_outcome: 'UNFILLED', bt_fill_time: null, bt_fill_scaled: null, bt_exit_time: null, bt_exit_scaled: null, bt_r_hundredths: 0, bt_net_minor: 0, gap_r_hundredths: 167, gap_minor: 21_000 }
    expect(SignalReconciliationSchema.safeParse(reconciliationRow(unfilled)).success).toBe(true)
  })

  it.each([
    ['reconciliation_scale_is_a_power_of_ten', { price_scale: 3 }],
    ['reconciliation_bt_outcome_is_known', { bt_outcome: 'WIN' }],
    ['reconciliation_bt_fill_is_a_minute', { bt_fill_time: MINUTE + 181 }],
    ['reconciliation_bt_exit_is_a_price', { bt_exit_scaled: 0 }],
    ['reconciliation_real_fill_is_a_price', { real_fill_scaled: -1 }],
    ['reconciliation_volume_is_a_volume', { volume_lots_hundredths: 0 }],
    ['reconciliation_real_r_is_whole', { real_r_hundredths: 300.5, gap_r_hundredths: 100.5 }], // the gap still real − bt
    ['reconciliation_reconciled_at_is_an_instant', { reconciled_at: 'today' }],
    ['reconciliation_gap_is_real_less_bt', { gap_r_hundredths: -32 }],
    ['reconciliation_gap_is_real_less_bt', { gap_minor: 4_550 }],
    ['reconciliation_bt_figures_go_with_a_fill', { bt_outcome: 'UNFILLED' }],
    ['reconciliation_bt_figures_go_with_a_fill', { bt_exit_time: null }],
    ['reconciliation_bt_figures_go_with_a_fill', { bt_exit_time: MINUTE + 120 }],
    ['reconciliation_real_exit_follows_its_fill', { real_exit_time: MINUTE }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('signal_reconciliations', reconciliationRow(over)) }).toThrow(refusedBy(constraint))
    expect(SignalReconciliationSchema.safeParse(reconciliationRow(over)).success).toBe(false)
  })

  it('holds one per signal and one per trade — the repository says the second was not new', () => {
    expect(addReconciliation(journal, SignalReconciliationSchema.parse(reconciliationRow()))).toBe(true)
    expect(addReconciliation(journal, SignalReconciliationSchema.parse(reconciliationRow({ gap_minor: -4_550, reconciled_at: '2026-11-02T08:00:00+03:30' })))).toBe(false)
    const other = insertCardBefore0057(journal, makeTradeCard(accountId)).id
    expect(() => { insert('signal_reconciliations', reconciliationRow({ trade_card_id: other })) }).toThrow(/UNIQUE constraint failed/)
  })
})

describe('both go with what they are about', () => {
  beforeEach(applyToToday)

  it('the account takes both, and nothing is left behind', () => {
    insert('edge_health', edgeRow())
    insert('signal_reconciliations', reconciliationRow())
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM edge_health) AS e, (SELECT COUNT(*) FROM signal_reconciliations) AS r').get()).toEqual({ e: 0, r: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the bin keeps a trade\'s reconciliation, out of the reads; its permanent delete takes it', () => {
    insert('signal_reconciliations', reconciliationRow())
    expect(deleteCard(journal, tradeId, INSTANT)).not.toBeNull()
    expect(journal.prepare('SELECT COUNT(*) AS n FROM signal_reconciliations').get()).toEqual({ n: 1 })
    expect(reconciliationsOfTrades(journal, [tradeId]).size).toBe(0)
    expect(deleteCardPermanently(journal, temp.mediaRoot, tradeId)).not.toBeNull()
    expect(journal.prepare('SELECT COUNT(*) AS n FROM signal_reconciliations').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
