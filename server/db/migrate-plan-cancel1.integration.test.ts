import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { PlanConditionEventSchema } from '../../shared/schemas/plan-condition.ts'
import { createAccount } from '../repository/accounts.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0079 } from '../test-support/cards-before-0079.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0079 on a journal that already exists** (PLAN-CANCEL-1A, D-1043 … D-1046): three `cards` columns (the
 * structural cancel, its reason, the plan's own expiry), `plan_condition_events` rebuilt for STRUCTURAL_CANCEL and its
 * `cancel_when`, `plan_closures` rebuilt for STRUCTURAL — every row copied as it was. Raw SQL for every CHECK: a restore
 * inserts rows directly, and SQLite judges a CHECK on an UPDATE only of the columns it names (data-integrity-reviewer's
 * minor 3). **Zod refuses first** what the CHECKs refuse (its M4): a row the schema let through and the table refused
 * would roll back the engine's whole minute, every minute.
 *
 * Red-proofs, each against this file alone: `structural_cancel_is_read_against_the_entry` taken out ("an entry cleared
 * under a level"); the reason's NUL test taken out ("one line"); `plan_condition_side_goes_with_a_structural_cancel`
 * taken out ("a structural cancel names its side"); the INSERT … SELECT of the events taken out ("keeps every event");
 * `closure_source_is_known` left at 0077's four ("takes STRUCTURAL").
 */
const MIGRATION = '0079_plan_cancel1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-11-20T13:25:00+03:30'
const DAY = '2026-11-20'
const BAR = Date.UTC(2026, 10, 20, 11, 41) / 1000 // 11:41 broker

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let plan: string
let note: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0079-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0078.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_196_379 })).id
  journal.prepare(
    `INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
     VALUES (?, 'XAUUSD', 100, 1, 1, 1, 'SEEDED', ?, ?)`,
  ).run(accountId, INSTANT, INSTANT)
  plan = insertCardBefore0079(journal, makeCard(accountId, { id: testId('plan'), kind: 'PLAN', body: 'Sell limit 3582.50.', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250 })).id
  note = insertCardBefore0079(journal, makeCard(accountId, { id: testId('note'), kind: 'NOTE', body: 'A note.', timeframe: null })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
const set = (id: string, assignments: string, ...values: unknown[]): void => { journal.prepare(`UPDATE cards SET ${assignments} WHERE id = ?`).run(...values, id) }
const all = (table: string): Record<string, unknown>[] => journal.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[]

/** A fired rule as the engine writes it: an INVALIDATION by default, every column named. */
const event = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('event'), account_id: accountId, card_id: plan, symbol: 'XAUUSD', side: 'SHORT', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND',
  fired_time: BAR + 300, bar_time: BAR, level_scaled: 359_150, price_scaled: 359_200, price_scale: 100, broker_offset_minutes: 120, broker_day: DAY,
  detected_at: AT, cancel_when: null, ...over,
})
const touch = (over: Record<string, unknown> = {}): Record<string, unknown> =>
  event({ condition: 'STRUCTURAL_CANCEL', invalidation_kind: null, fired_time: BAR + 60, level_scaled: 356_000, price_scaled: 355_990, cancel_when: 'LE', ...over })
const insertEvent = (row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO plan_condition_events (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const close = (source: string): void => {
  journal.prepare('INSERT INTO plan_closures (id, card_id, source, closed_at, created_at) VALUES (?, ?, ?, ?, ?)').run(testId('closure'), plan, source, AT, AT)
}

describe('0079 on a journal that already exists', () => {
  it('is the one after 0078', () => {
    expect(BEFORE.at(-1)).toBe('0078_ux11a2.sql')
  })

  it('keeps every card, event and closure exactly — the new columns null on each', () => {
    const old = Object.fromEntries(Object.entries(event()).filter(([column]) => column !== 'cancel_when'))
    insertEvent(old)
    journal.prepare("INSERT INTO plan_closures (id, card_id, source, closed_at, created_at) VALUES ('closure-1', ?, 'LAPSED', ?, ?)").run(note, AT, AT)
    const cards = all('cards')
    const events = all('plan_condition_events')
    const closures = all('plan_closures')

    apply()

    expect(all('cards')).toEqual(cards.map((row) => ({ ...row, structural_cancel_price_scaled: null, structural_cancel_reason: null, plan_expiry_broker_minute: null })))
    expect(all('plan_condition_events')).toEqual(events.map((row) => ({ ...row, cancel_when: null })))
    expect(all('plan_closures')).toEqual(closures)
    expect(journal.pragma('foreign_key_check')).toEqual([])
    const tables = journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND (name LIKE 'plan_closures%' OR name LIKE 'plan_condition_events%')").all()
    expect(tables).toEqual([{ name: 'plan_condition_events' }, { name: 'plan_closures' }])
    const index = journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'plan_condition_events' AND name NOT LIKE 'sqlite_%'").all()
    expect(index).toEqual([{ name: 'idx_plan_condition_events_day' }])
  })
})

describe('a #plan’s structural cancel, its reason, its own expiry', () => {
  beforeEach(apply)

  it('a level away from the entry, its one-line reason, a minute of the broker’s day', () => {
    expect(() => { set(plan, 'structural_cancel_price_scaled = ?, structural_cancel_reason = ?, plan_expiry_broker_minute = ?', 356_000, 'اگر قیمت بدون برگشت بریزد', 13 * 60) }).not.toThrow()
    expect(() => { set(plan, 'plan_expiry_broker_minute = ?', 1439) }).not.toThrow()
  })

  it('never the entry itself, never without one — an entry cleared or moved onto it, alone, is refused too', () => {
    expect(() => { set(plan, 'structural_cancel_price_scaled = ?', 358_250) }).toThrow(refusedBy('structural_cancel_is_read_against_the_entry'))
    set(plan, 'structural_cancel_price_scaled = ?', 356_000)
    expect(() => { set(plan, 'entry_price_scaled = NULL') }).toThrow(refusedBy('structural_cancel_is_read_against_the_entry'))
    expect(() => { set(plan, 'entry_price_scaled = ?', 356_000) }).toThrow(refusedBy('structural_cancel_is_read_against_the_entry'))
    expect(() => { set(plan, 'structural_cancel_price_scaled = ?', 0) }).toThrow(refusedBy('structural_cancel_is_a_price'))
  })

  it('a #plan’s alone', () => {
    expect(() => { set(note, 'entry_price_scaled = NULL, structural_cancel_price_scaled = ?', 356_000) }).toThrow(refusedBy('structural_cancel_only_on_a_plan|structural_cancel_is_read_against_the_entry'))
    expect(() => { set(note, 'plan_expiry_broker_minute = ?', 600) }).toThrow(refusedBy('plan_expiry_only_on_a_plan'))
  })

  it('a reason goes with its level — written without one, or left when the level is cleared, is refused', () => {
    expect(() => { set(plan, 'structural_cancel_reason = ?', 'why') }).toThrow(refusedBy('structural_cancel_reason_goes_with_its_level'))
    set(plan, 'structural_cancel_price_scaled = ?, structural_cancel_reason = ?', 356_000, 'why')
    expect(() => { set(plan, 'structural_cancel_price_scaled = NULL') }).toThrow(refusedBy('structural_cancel_reason_goes_with_its_level'))
  })

  it('one line: no line end, tab, NUL or separator, trimmed, 1–200 characters', () => {
    set(plan, 'structural_cancel_price_scaled = ?', 356_000)
    for (const reason of ['two\nlines', 'a\rb', 'a\tb', 'a\u0000b', 'a b', 'a b', ' leading', 'trailing ', '', 'x'.repeat(201)]) {
      expect(() => { set(plan, 'structural_cancel_reason = ?', reason) }, JSON.stringify(reason)).toThrow(refusedBy('structural_cancel_reason_is_one_line'))
    }
    expect(() => { set(plan, 'structural_cancel_reason = ?', 'x'.repeat(200)) }).not.toThrow()
  })

  it('a whole minute of the day: 0 … 1439', () => {
    for (const minute of [-1, 1440, 12.5, '13:00']) expect(() => { set(plan, 'plan_expiry_broker_minute = ?', minute) }, String(minute)).toThrow(refusedBy('plan_expiry_is_a_minute_of_the_day'))
  })
})

describe('STRUCTURAL_CANCEL — the table holds it, and Zod refuses first what the table refuses (reviewer’s M4)', () => {
  beforeEach(apply)

  it('a touch at or beyond its level on its own side, an M1 bar’s close its minute', () => {
    expect(() => { insertEvent(touch()) }).not.toThrow()
    expect(PlanConditionEventSchema.safeParse(touch()).success).toBe(true)
    expect(() => { insertEvent(touch({ id: testId('event'), card_id: note, cancel_when: 'GE', level_scaled: 359_000, price_scaled: 359_000 })) }).not.toThrow()
  })

  it('every malformed row: refused by the table, and by the schema before it', () => {
    const bad: readonly (readonly [string, Record<string, unknown>])[] = [
      ['plan_condition_side_goes_with_a_structural_cancel', touch({ cancel_when: null })],
      ['plan_condition_side_goes_with_a_structural_cancel', event({ cancel_when: 'LE' })],
      ['plan_condition_cancel_when_is_known', touch({ cancel_when: 'EQ' })],
      ['plan_condition_bar_goes_with_a_bar_rule', touch({ bar_time: null })],
      ['plan_condition_level_goes_with_a_level_rule', touch({ level_scaled: null })],
      ['plan_condition_price_is_beyond_its_level', touch({ price_scaled: 356_010 })],
      ['plan_condition_price_is_beyond_its_level', touch({ cancel_when: 'GE', price_scaled: 355_990 })],
      ['plan_condition_structural_cancel_is_an_m1_bar', touch({ fired_time: BAR + 300 })],
      ['plan_condition_kind_goes_with_an_invalidation', touch({ invalidation_kind: 'TRADES_BEYOND' })],
    ]
    for (const [constraint, row] of bad) {
      expect(PlanConditionEventSchema.safeParse(row).success, constraint).toBe(false)
      expect(() => { insertEvent(row) }, constraint).toThrow(refusedBy(constraint))
    }
  })

  it('once per plan and condition, as every rule (D-860): a second touch keeps nothing', () => {
    insertEvent(touch())
    expect(() => { insertEvent(touch({ id: testId('event'), level_scaled: 355_000, price_scaled: 354_990 })) }).toThrow(/UNIQUE constraint failed/)
  })
})

describe('STRUCTURAL «لغو ساختاری» — a closure without evidence', () => {
  beforeEach(apply)

  it('takes STRUCTURAL with no broker evidence, and refuses any', () => {
    expect(() => { close('STRUCTURAL') }).not.toThrow()
    journal.prepare('DELETE FROM plan_closures').run()
    expect(() => {
      journal.prepare("INSERT INTO plan_closures (id, card_id, source, order_ticket, order_state, broker_time, closed_at, created_at) VALUES (?, ?, 'STRUCTURAL', 'ORDER:356967003', 'EXPIRED', '2026-11-20T11:42:00', ?, ?)")
        .run(testId('closure'), plan, AT, AT)
    }).toThrow(refusedBy('order_ticket_iff_broker'))
    expect(() => { close('VOIDED') }).toThrow(refusedBy('closure_source_is_known'))
  })

  it('the closure rows the old table took are taken as they were', () => {
    for (const source of ['WITHDRAWN', 'EXPIRED', 'LAPSED']) {
      journal.prepare('DELETE FROM plan_closures').run()
      expect(() => { close(source) }, source).not.toThrow()
    }
  })
})
