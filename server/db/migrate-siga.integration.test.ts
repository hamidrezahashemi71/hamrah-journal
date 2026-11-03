import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ContextProposalRowSchema, SignalSchema } from '../../shared/schemas/signal.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { addContextProposal, getContextProposal } from '../repository/context-proposals.ts'
import { addSignal, listSignalsOfDay } from '../repository/signals.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0052 on a journal that already exists** (SIG-A, D-856), and its two tables' guarantees held at the table:
 * raw SQL for every CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the schema
 * refusing each of the same rows, so the two can never drift apart.
 */
const MIGRATION = '0052_siga.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

/** Every migration after 0052: today's account delete counts what they add (0059's lessons, MENTOR-1A). */
const applyTheRest = (): void => {
  const after = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file > MIGRATION).sort()
  for (const file of after) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  expect(migrateDeliberately(journal, scratch)).toEqual(after)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0052-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0051.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`(CHECK|UNIQUE) constraint failed: ${constraint}`)
const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

const MINUTE = Date.UTC(2026, 9, 9, 10, 51) / 1000
const signalRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('signal'), account_id: accountId, symbol: 'XAUUSD', signal_time: MINUTE, broker_day: '2026-10-09', side: 'LONG',
  e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 180,
  context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: INSTANT, ...over,
})
const proposalRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('proposal'), account_id: accountId, broker_day: '2026-10-09', symbol: 'XAUUSD', label: 'UP', ratio_bp: 7_712,
  move_atr_hundredths: 1_190, m5_bars: 102, computed_at: INSTANT, ...over,
})

describe('0052 on a journal that already exists', () => {
  it('is the one after 0051', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0051_plan3.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0051_plan3.sql')
  })

  it('keeps every account and every table as it was, and starts both tables empty', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT IN ('signals', 'context_proposals', 'idx_signals_day') AND name NOT LIKE 'sqlite_autoindex_signals%' AND name NOT LIKE 'sqlite_autoindex_context_proposals%' ORDER BY name").all()
    const before = [listAccounts(journal), tables()]
    apply()
    expect([listAccounts(journal), tables()]).toEqual(before)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM signals) AS s, (SELECT COUNT(*) FROM context_proposals) AS p').get()).toEqual({ s: 0, p: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('signals — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row, which the schema also takes', () => {
    insert('signals', signalRow())
    expect(SignalSchema.safeParse(signalRow()).success).toBe(true)
    expect(journal.prepare('SELECT status FROM signals').get()).toEqual({ status: 'SHADOW' })
  })

  it.each([
    ['signal_id_is_an_id', { id: 'short' }],
    ['signal_symbol_is_a_symbol', { symbol: '' }],
    ['signal_time_is_a_minute', { signal_time: MINUTE + 30 }],
    ['signal_day_is_its_minutes_day', { broker_day: '2026-10-08' }],
    ['signal_day_is_its_minutes_day', { signal_time: 253_402_300_800, broker_day: '9999-12-31' }], // date() is NULL past 9999
    ['signal_side_is_known', { side: 'BUY' }],
    ['signal_e1_is_a_price', { e1_scaled: 0 }],
    ['signal_sl_is_a_price', { sl_scaled: 4155245.5 }],
    ['signal_tp_is_a_price', { tp_scaled: -1 }],
    ['signal_atr_is_a_distance', { atr_scaled: -1 }],
    ['signal_scale_is_a_power_of_ten', { price_scale: 256 }],
    ['signal_offset_is_a_quarter_hour', { broker_offset_minutes: 181 }],
    ['signal_context_is_known', { context_in_force: 'TREND' }],
    ['signal_news_is_a_flag', { news_blocked: 2 }],
    ['signal_status_is_known', { status: 'SENT' }],
    ['signal_detected_at_is_an_instant', { detected_at: '2026-10-09 10:53' }],
    ['signal_levels_are_on_their_sides', { sl_scaled: 4_170_000 }],
    ['signal_levels_are_on_their_sides', { side: 'SHORT' }],
    ['signal_with_the_trend_on_a_trend_day', { context_in_force: 'DOWN' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('signals', signalRow(over)) }).toThrow(refusedBy(constraint))
    expect(SignalSchema.safeParse(signalRow(over)).success).toBe(false)
  })

  it('takes news_blocked unknown (NULL) — never read as "no news"', () => {
    insert('signals', signalRow({ news_blocked: null }))
    expect(journal.prepare('SELECT news_blocked FROM signals').get()).toEqual({ news_blocked: null })
  })

  it('holds one signal per account, symbol and minute — and the repository says the second was not new', () => {
    expect(addSignal(journal, SignalSchema.parse(signalRow()))).toBe(true)
    expect(addSignal(journal, SignalSchema.parse(signalRow({ id: testId('again'), detected_at: '2026-10-09T13:55:00+03:30' })))).toBe(false)
    expect(() => { insert('signals', signalRow({ id: testId('raw') })) }).toThrow(/UNIQUE constraint failed/)
    expect(listSignalsOfDay(journal, accountId, '2026-10-09')).toHaveLength(1)
    // Another symbol on the same minute is another signal.
    expect(addSignal(journal, SignalSchema.parse(signalRow({ id: testId('us30'), symbol: 'US30' })))).toBe(true)
  })
})

describe('context_proposals — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a proposal and an UNKNOWN with no figures', () => {
    insert('context_proposals', proposalRow())
    insert('context_proposals', proposalRow({ id: testId('unknown'), broker_day: '2026-10-10', label: 'UNKNOWN', ratio_bp: null, move_atr_hundredths: null, m5_bars: 41 }))
    expect(ContextProposalRowSchema.safeParse(proposalRow()).success).toBe(true)
  })

  it.each([
    ['context_proposal_id_is_an_id', { id: 'x' }],
    ['context_proposal_day_is_a_day', { broker_day: '9 Oct' }],
    ['context_proposal_symbol_is_a_symbol', { symbol: '' }],
    ['context_proposal_label_is_known', { label: 'TR' }],
    ['context_proposal_ratio_is_a_ratio', { ratio_bp: 10_001 }],
    ['context_proposal_move_is_a_multiple', { move_atr_hundredths: -1 }],
    ['context_proposal_bars_is_a_count', { m5_bars: -1 }],
    ['context_proposal_computed_at_is_an_instant', { computed_at: 'yesterday' }],
    ['context_proposal_figures_go_with_a_label', { label: 'UNKNOWN' }],
    ['context_proposal_figures_go_with_a_label', { ratio_bp: null, move_atr_hundredths: null }],
    ['context_proposal_figures_go_with_a_label', { move_atr_hundredths: null }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('context_proposals', proposalRow(over)) }).toThrow(refusedBy(constraint))
    expect(ContextProposalRowSchema.safeParse(proposalRow(over)).success).toBe(false)
  })

  it('holds one proposal per account and broker day, never replaced', () => {
    expect(addContextProposal(journal, ContextProposalRowSchema.parse(proposalRow()))).toBe(true)
    expect(addContextProposal(journal, ContextProposalRowSchema.parse(proposalRow({ id: testId('later'), label: 'RANGE' })))).toBe(false)
    expect(getContextProposal(journal, accountId, '2026-10-09')?.label).toBe('UP')
  })
})

describe('both go with their account', () => {
  beforeEach(apply)

  it('are removed by the account delete, and nothing else is left behind', () => {
    insert('signals', signalRow())
    insert('context_proposals', proposalRow())
    applyTheRest() // the rows written at 0052, the journal brought to today, whose delete the account goes through
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM signals) AS s, (SELECT COUNT(*) FROM context_proposals) AS p').get()).toEqual({ s: 0, p: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
