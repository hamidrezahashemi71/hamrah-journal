import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { PLAN_PARTS_COLUMNS } from '../../shared/schemas/plan-parts.ts'
import { createAccount } from '../repository/accounts.ts'
import { COLUMN_NAMES } from '../repository/card-columns.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0096 } from '../test-support/cards-before-0096.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0096 on a journal that already exists** (PLAN-PARTS-2, D-1235): a #plan's second target and its first half's
 * lots, and which half an order places — four columns, NULL on every row, nothing back-filled. Raw SQL for each CHECK,
 * one column at a time where a patch could name one alone: the app's own sentences come first (`plan-parts.ts`).
 *
 * Red-proofs, each against this file alone, each by taking one rule out of 0096: `volume_lots_hundredths IS NOT NULL`;
 * `card_target2_is_beyond_the_first`; `card_parts_whole`; `executor_part_of_goes_with_the_second_half`;
 * `executor_part_of_another`; `card_target2_only_on_a_plan`; the UNIQUE index; each trigger; and `part_of` given ON DELETE CASCADE.
 */
const MIGRATION = '0096_plan_parts.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let long: string
let short: string
let trade: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0096-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0095.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_196_379 })).id
  const plan = { kind: 'PLAN', symbol: 'XAUUSD', volume_lots_hundredths: 17 } as const
  long = insertCardBefore0096(journal, makeCard(accountId, { ...plan, id: testId('long'), direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000 })).id
  short = insertCardBefore0096(journal, makeCard(accountId, { ...plan, id: testId('short'), direction: 'SHORT', entry_price_scaled: 415_000, stop_price_scaled: 416_000, target_price_scaled: 414_000 })).id
  trade = insertCardBefore0096(journal, makeCard(accountId, { ...plan, id: testId('trade'), kind: 'TRADE', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000 })).id
  order('first001', long)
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
function order(id: string, planId: string, halves: { part?: number | null; part_of?: string | null } = {}, account = accountId): void {
  const row: Record<string, unknown> = {
    id, account_id: account, plan_card_id: planId, login: 53_196_379, status: 'SENT', risk_minor: 5_200, expires_broker: '2026-12-26T15:58:00',
    last_ack_n: 0, created_at: '2026-12-26T12:28:00.000Z', updated_at: '2026-12-26T12:28:00.000Z', ...halves,
  }
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO executor_orders (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const setIn = (table: 'cards' | 'executor_orders') => (id: string, assignments: string, ...values: unknown[]): void => {
  journal.prepare(`UPDATE ${table} SET ${assignments} WHERE id = ?`).run(...values, id)
}
const setCard = setIn('cards')
const setOrder = setIn('executor_orders')
const all = (table: string): Record<string, unknown>[] => journal.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<string, unknown>[]
const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const TWO = 'target2_price_scaled = ?, part1_lots_hundredths = ?'

describe('0096 on a journal that already exists', () => {
  it('is the one after 0095', () => {
    expect(BEFORE.at(-1)).toBe('0095_day_symbols.sql')
  })

  it('keeps every card and order exactly — the four columns null on each', () => {
    const [cards, orders] = [all('cards'), all('executor_orders')]
    expect([cards.length, orders.length]).toEqual([3, 1])
    apply()
    expect(all('cards')).toEqual(cards.map((row) => ({ ...row, target2_price_scaled: null, part1_lots_hundredths: null })))
    expect(all('executor_orders')).toEqual(orders.map((row) => ({ ...row, part: null, part_of: null })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
    const columns = (journal.prepare("SELECT name FROM pragma_table_info('cards') ORDER BY cid").all() as { name: string }[]).map((column) => column.name)
    expect(columns.slice(-2), 'the order COLUMN_NAMES follows').toEqual([...PLAN_PARTS_COLUMNS])
    expect(COLUMN_NAMES.slice(-2)).toEqual([...PLAN_PARTS_COLUMNS])
  })
})

describe('a #plan’s two halves', () => {
  beforeEach(apply)

  it('a second target beyond the first, above on a LONG and below on a SHORT', () => {
    expect(() => { setCard(long, TWO, 417_000, 9) }).not.toThrow()
    expect(() => { setCard(short, TWO, 413_000, 9) }).not.toThrow()
    for (const [id, price] of [[long, 416_000], [long, 415_500], [short, 414_000], [short, 414_500]] as const) {
      expect(() => { setCard(id, TWO, price, 9) }, String(price)).toThrow(refusedBy('card_target2_is_beyond_the_first'))
    }
    expect(() => { setCard(long, TWO, 0, 9) }).toThrow(refusedBy('card_target2_is_a_price'))
  })

  it('stays beyond it: the side turned or cleared, the first target moved onto it or cleared — each alone — is refused', () => {
    setCard(long, TWO, 417_000, 9)
    for (const [assignment, value] of [['direction = ?', 'SHORT'], ['direction = ?', null], ['target_price_scaled = ?', 417_000], ['target_price_scaled = ?', null]] as const) {
      expect(() => { setCard(long, assignment, value) }, `${assignment} ${String(value)}`).toThrow(refusedBy('card_target2_is_beyond_the_first'))
    }
    expect(() => { setCard(long, 'body = ?', 'words') }).not.toThrow()
  })

  it('a first half of at least one hundredth that leaves a second one — the total cut to it, or cleared, is refused', () => {
    for (const part1 of [0, -1, 17, 18, 8.5, 'half']) expect(() => { setCard(long, TWO, 417_000, part1) }, String(part1)).toThrow(refusedBy('card_part1_lots_leave_a_second_half'))
    setCard(long, TWO, 417_000, 16)
    expect(() => { setCard(long, 'volume_lots_hundredths = ?', 16) }).toThrow(refusedBy('card_part1_lots_leave_a_second_half'))
    expect(() => { setCard(long, 'volume_lots_hundredths = NULL') }).toThrow(refusedBy('card_part1_lots_leave_a_second_half'))
  })

  it('both or neither, and a #plan’s alone', () => {
    expect(() => { setCard(long, 'target2_price_scaled = ?', 417_000) }).toThrow(refusedBy('card_parts_whole'))
    expect(() => { setCard(long, 'part1_lots_hundredths = ?', 9) }).toThrow(refusedBy('card_parts_whole'))
    setCard(long, TWO, 417_000, 9)
    expect(() => { setCard(long, 'target2_price_scaled = NULL') }).toThrow(refusedBy('card_parts_whole'))
    expect(() => { setCard(long, 'target2_price_scaled = NULL, part1_lots_hundredths = NULL') }).not.toThrow()
    // A #trade, not a #note: an older CHECK refuses a note any symbol or price, so a note would pass with this rule gone.
    expect(() => { setCard(trade, TWO, 417_000, 9) }).toThrow(refusedBy('card_target2_only_on_a_plan'))
  })
})

describe('an order’s half', () => {
  beforeEach(() => {
    apply()
    setOrder('first001', 'part = 1')
  })

  it('is the first, or the second with its first — never a second alone, a first with one, or a third', () => {
    expect(() => { order('second01', long, { part: 2, part_of: 'first001' }) }).not.toThrow()
    expect(() => { order('alone001', long, { part: 2 }) }).toThrow(refusedBy('executor_part_of_goes_with_the_second_half'))
    expect(() => { order('third001', long, { part: 3 }) }).toThrow(refusedBy('executor_part_is_a_half'))
    order('other001', long)
    expect(() => { setOrder('other001', "part = 1, part_of = 'first001'") }).toThrow(/executor_part_of_goes_with_the_second_half|UNIQUE/)
  })

  it('never its own first half — an order that is a first half turned on itself', () => {
    // Only from `part` 1 does the trigger find a first half, so only here does the CHECK stand alone.
    expect(() => { setOrder('first001', "part = 2, part_of = 'first001'") }).toThrow(refusedBy('executor_part_of_another'))
  })

  it('one second half per first', () => {
    order('second01', long, { part: 2, part_of: 'first001' })
    expect(() => { order('second02', long, { part: 2, part_of: 'first001' }) }).toThrow(/UNIQUE constraint failed: executor_orders.part_of/)
  })

  it('names a first half of its own account and plan — on the insert and on an update alike', () => {
    order('plain001', long)
    order('elsew001', short, { part: 1 })
    for (const target of ['nosuchid', 'plain001', 'elsew001']) {
      expect(() => { order('second01', long, { part: 2, part_of: target }) }, target).toThrow(/executor_part_of_same_plan/)
    }
    order('second01', long)
    for (const target of ['nosuchid', 'plain001', 'elsew001']) {
      expect(() => { setOrder('second01', 'part = 2, part_of = ?', target) }, target).toThrow(/executor_part_of_same_plan/)
    }
    expect(() => { setOrder('second01', "part = 2, part_of = 'first001'") }).not.toThrow()
  })

  it('a plan destroyed for good leaves the pair; a first half alone is not deleted from under it; an account takes both', () => {
    order('second01', long, { part: 2, part_of: 'first001' })
    journal.prepare('DELETE FROM cards WHERE id = ?').run(long)
    expect(all('executor_orders').map(({ id, plan_card_id, part, part_of }) => ({ id, plan_card_id, part, part_of }))).toEqual([
      { id: 'first001', plan_card_id: null, part: 1, part_of: null }, { id: 'second01', plan_card_id: null, part: 2, part_of: 'first001' },
    ])
    expect(() => { journal.prepare("DELETE FROM executor_orders WHERE id = 'first001'").run() }).toThrow(/FOREIGN KEY/)
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(all('executor_orders')).toEqual([])
  })
})
