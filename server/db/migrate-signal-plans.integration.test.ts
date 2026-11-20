import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { addSignal } from '../repository/signals.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0079 } from '../test-support/cards-before-0079.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0080 on a journal that already exists** (UX-11 item 29, D-1052): one new table, `signal_plans`, and nothing
 * else — every signal and every card as it was, nothing back-filled. Raw SQL for every CHECK, the PRIMARY KEY, the UNIQUE
 * and the three cascades: a restore inserts rows directly.
 */
const MIGRATION = '0080_signal_plans.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-20'
const MADE = '2026-11-20T12:02:00.000Z'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let plan: string
let second: string
let signal: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0080-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0079.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_196_379 })).id
  journal.prepare(
    `INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
     VALUES (?, 'XAUUSD', 100, 1, 1, 1, 'SEEDED', ?, ?)`,
  ).run(accountId, INSTANT, INSTANT)
  plan = insertCardBefore0079(journal, makeCard(accountId, { id: testId('plan'), kind: 'PLAN', body: 'Sell limit 3582.50.', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250 })).id
  second = insertCardBefore0079(journal, makeCard(accountId, { id: testId('second'), kind: 'PLAN', body: 'Again.', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250 })).id
  signal = testId('signal')
  addSignal(journal, {
    id: signal, account_id: accountId, symbol: 'XAUUSD', signal_time: Date.UTC(2026, 10, 20, 12, 1) / 1000, broker_day: DAY, side: 'SHORT',
    e1_scaled: 358_250, sl_scaled: 359_150, tp_scaled: 356_000, atr_scaled: 150, price_scale: 100, broker_offset_minutes: 120,
    context_in_force: 'NONE', news_blocked: null, status: 'SHADOW', detected_at: INSTANT,
  })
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
const link = (over: Record<string, unknown> = {}): void => {
  const row = { signal_id: signal, card_id: plan, account_id: accountId, made_at: MADE, ...over }
  journal.prepare('INSERT INTO signal_plans (signal_id, card_id, account_id, made_at) VALUES (@signal_id, @card_id, @account_id, @made_at)').run(row)
}
const rows = (): unknown[] => journal.prepare('SELECT * FROM signal_plans ORDER BY rowid').all()
const snapshot = (): unknown => ({
  cards: journal.prepare('SELECT * FROM cards ORDER BY id').all(),
  signals: journal.prepare('SELECT * FROM signals ORDER BY id').all(),
})

describe('0080 — signal_plans (D-1052)', () => {
  it('adds the one table and changes no row — nothing is back-filled', () => {
    const before = snapshot()
    apply()
    expect(snapshot()).toEqual(before)
    expect(rows()).toEqual([])
  })

  it('takes a plan made from a signal', () => {
    apply()
    link()
    expect(rows()).toEqual([{ signal_id: signal, card_id: plan, account_id: accountId, made_at: MADE }])
  })

  it('refuses a second plan from one signal, and one plan from two', () => {
    apply()
    link()
    expect(() => { link({ card_id: second }) }).toThrow(/UNIQUE constraint failed: signal_plans.signal_id/)
    const other = testId('other-signal')
    journal.prepare('INSERT INTO signals SELECT ?, account_id, symbol, signal_time + 60, broker_day, side, e1_scaled, sl_scaled, tp_scaled, atr_scaled, price_scale, broker_offset_minutes, context_in_force, news_blocked, status, detected_at FROM signals WHERE id = ?').run(other, signal)
    expect(() => { link({ signal_id: other }) }).toThrow(/UNIQUE constraint failed: signal_plans.card_id/)
  })

  it('refuses a made_at off UTC, an id of the wrong shape, and a signal, a card or an account that is not there', () => {
    apply()
    expect(() => { link({ made_at: '2026-11-20T15:32:00+03:30' }) }).toThrow(/CHECK constraint failed: signal_plan_made_at_is_utc/)
    expect(() => { link({ card_id: 'short' }) }).toThrow(/CHECK constraint failed: signal_plan_card_is_an_id/)
    expect(() => { link({ signal_id: 'short' }) }).toThrow(/CHECK constraint failed: signal_plan_signal_is_an_id/)
    expect(() => { link({ signal_id: null }) }).toThrow(/CHECK constraint failed: signal_plan_signal_is_an_id/) // the key has no NOT NULL: this CHECK refuses it
    expect(() => { link({ account_id: 'short' }) }).toThrow(/CHECK constraint failed: signal_plan_account_is_an_id/)
    expect(() => { link({ signal_id: testId('absent') }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { link({ card_id: testId('absent') }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { link({ account_id: testId('absent') }) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('goes with its plan, its signal or its account', () => {
    apply()
    const again = testId('signal-again') // a second signal of the account, for the account's own cascade below
    journal.prepare('INSERT INTO signals SELECT ?, account_id, symbol, signal_time + 120, broker_day, side, e1_scaled, sl_scaled, tp_scaled, atr_scaled, price_scale, broker_offset_minutes, context_in_force, news_blocked, status, detected_at FROM signals WHERE id = ?').run(again, signal)
    link()
    journal.prepare('DELETE FROM cards WHERE id = ?').run(plan)
    expect(rows()).toEqual([])
    link({ card_id: second })
    journal.prepare('DELETE FROM signals WHERE id = ?').run(signal)
    expect(rows()).toEqual([])
    link({ signal_id: again, card_id: second })
    // Gone with the account — reached through its signal's and its plan's cascades too, in the same statement, so the
    // account's own clause is belt and braces: this holds the outcome, not that clause alone.
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(rows()).toEqual([])
  })
})
