import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0081 on a journal that already exists** (UX-11 item 3, D-1067, D-1068): one new table, `plan_chart_lines`,
 * and nothing else — every card as it was, nothing back-filled (a plan with no row draws all its lines). Raw SQL for each
 * CHECK by its name, the PRIMARY KEY and the cascade: a restore inserts rows directly. And the widening PLAN-CANCEL-1B
 * will make — two more line columns by ADD COLUMN, no rebuild — demonstrated here on a copy, so that session inherits a
 * fact and not a belief (data-integrity-reviewer's note 8).
 */
const MIGRATION = '0081_plan_chart_lines.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const SET = '2026-11-22T08:15:00.000Z'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let plan: string
let second: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0081-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0080.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  // 0080 changed no column of `cards`, so today's writer writes a card of a journal at 0080 as it was.
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_196_379 })).id
  journal.prepare(
    `INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
     VALUES (?, 'XAUUSD', 100, 1, 1, 1, 'SEEDED', ?, ?)`,
  ).run(accountId, INSTANT, INSTANT)
  plan = createCard(journal, makeCardOfKind(accountId, CARD_KINDS.PLAN, { id: testId('plan') }), BY_OWNER).id
  second = createCard(journal, makeCardOfKind(accountId, CARD_KINDS.PLAN, { id: testId('second') }), BY_OWNER).id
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
const put = (over: Record<string, unknown> = {}): void => {
  const row = { card_id: plan, show_entry: 0, show_stop: 0, show_target: 1, set_at: SET, ...over }
  journal.prepare('INSERT INTO plan_chart_lines (card_id, show_entry, show_stop, show_target, set_at) VALUES (@card_id, @show_entry, @show_stop, @show_target, @set_at)').run(row)
}
const rows = (): unknown[] => journal.prepare('SELECT * FROM plan_chart_lines ORDER BY card_id').all()

describe('0081 — plan_chart_lines (D-1067, D-1068)', () => {
  it('adds the one table and changes no row — nothing is back-filled', () => {
    const before = journal.prepare('SELECT * FROM cards ORDER BY id').all()
    apply()
    expect(journal.prepare('SELECT * FROM cards ORDER BY id').all()).toEqual(before)
    expect(rows()).toEqual([])
  })

  it('takes a plan whose target alone is drawn, and no second row for it', () => {
    apply()
    put()
    expect(rows()).toEqual([{ card_id: plan, show_entry: 0, show_stop: 0, show_target: 1, set_at: SET }])
    expect(() => { put({ show_entry: 1 }) }).toThrow(/UNIQUE constraint failed: plan_chart_lines.card_id/)
  })

  it('refuses, each by its own name, a flag that is not one, all three off, a set_at off UTC, an id of the wrong shape and a card that is not there', () => {
    apply()
    expect(() => { put({ show_entry: 2 }) }).toThrow(/CHECK constraint failed: chart_lines_entry_is_a_flag/)
    expect(() => { put({ show_stop: -1 }) }).toThrow(/CHECK constraint failed: chart_lines_stop_is_a_flag/)
    expect(() => { put({ show_target: 'yes' }) }).toThrow(/CHECK constraint failed: chart_lines_target_is_a_flag/)
    expect(() => { put({ show_target: 0 }) }).toThrow(/CHECK constraint failed: chart_lines_one_price_line_on/)
    expect(() => { put({ set_at: '2026-11-22T11:45:00+03:30' }) }).toThrow(/CHECK constraint failed: chart_lines_set_at_is_utc/)
    expect(() => { put({ set_at: 'soon' }) }).toThrow(/CHECK constraint failed: chart_lines_set_at_is_utc/)
    expect(() => { put({ card_id: 'short' }) }).toThrow(/CHECK constraint failed: chart_lines_card_is_an_id/)
    expect(() => { put({ card_id: null }) }).toThrow(/CHECK constraint failed: chart_lines_card_is_an_id/) // the key has no NOT NULL: this CHECK refuses it
    expect(() => { put({ card_id: testId('absent') }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(rows()).toEqual([])
  })

  it('defaults every line to on — the writer deletes such a row (its one statement), so none is ever kept', () => {
    apply()
    journal.prepare('INSERT INTO plan_chart_lines (card_id, set_at) VALUES (?, ?)').run(plan, SET)
    expect(rows()).toEqual([{ card_id: plan, show_entry: 1, show_stop: 1, show_target: 1, set_at: SET }])
  })

  it('stays with a plan in the bin, and goes with a plan destroyed for good and with its account', () => {
    apply()
    put()
    put({ card_id: second, show_entry: 1, show_stop: 0, show_target: 0 })
    journal.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run(SET, plan) // the bin is a mark (D-218)
    expect(rows()).toHaveLength(2)
    journal.prepare('DELETE FROM cards WHERE id = ?').run(plan)
    expect(rows()).toEqual([{ card_id: second, show_entry: 1, show_stop: 0, show_target: 0, set_at: SET }])
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(rows()).toEqual([])
  })

  it('widens by ADD COLUMN with no rebuild — PLAN-CANCEL-1B’s two lines, off by default, their own CHECKs, the table’s CHECK kept', () => {
    apply()
    put()
    journal.exec(`ALTER TABLE plan_chart_lines ADD COLUMN show_cancel INTEGER NOT NULL DEFAULT 0
      CONSTRAINT chart_lines_cancel_is_a_flag CHECK ( show_cancel IN (0, 1) )`)
    journal.exec(`ALTER TABLE plan_chart_lines ADD COLUMN show_invalidation INTEGER NOT NULL DEFAULT 0
      CONSTRAINT chart_lines_invalidation_is_a_flag CHECK ( show_invalidation IN (0, 1) )`)
    expect(rows()).toEqual([{ card_id: plan, show_entry: 0, show_stop: 0, show_target: 1, set_at: SET, show_cancel: 0, show_invalidation: 0 }])
    expect(() => journal.prepare('UPDATE plan_chart_lines SET show_cancel = 2 WHERE card_id = ?').run(plan)).toThrow(/CHECK constraint failed: chart_lines_cancel_is_a_flag/)
    expect(() => journal.prepare('UPDATE plan_chart_lines SET show_target = 0, show_cancel = 1 WHERE card_id = ?').run(plan)).toThrow(/CHECK constraint failed: chart_lines_one_price_line_on/)
    // The plan off the chart keeps its lines at their defaults (the writer's rule), and a level line of its own.
    journal.prepare('UPDATE plan_chart_lines SET show_entry = 1, show_stop = 1, show_cancel = 1 WHERE card_id = ?').run(plan)
    expect(journal.prepare('SELECT show_entry, show_stop, show_target, show_cancel FROM plan_chart_lines WHERE card_id = ?').get(plan)).toEqual({ show_entry: 1, show_stop: 1, show_target: 1, show_cancel: 1 })
  })
})
