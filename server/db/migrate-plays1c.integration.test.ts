import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { cardBefore0071, insertCardBefore0071 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0071 on a journal that already exists** (PLAYS-1C, D-1002): two columns added, NULL on every row, every
 * other column as it was. The table holds the rules itself: an amount above 0 in whole minor units, on a #trade only,
 * with its moment or not at all — and, once typed, never changed to another amount or moment. **Clearing both is the one
 * change it lets through**: the 15-second undo, whose window is the writer's by his ruling of 2026-11-14 (Q1).
 *
 * Red-proofs, each against this file alone, each by taking one rule out of 0071: `risk_typed_is_money`,
 * `risk_typed_only_on_a_trade`, `risk_typed_at_goes_with_its_amount`, `risk_typed_at_is_an_instant`, the trigger.
 */
const MIGRATION = '0071_plays1c.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-11-14T14:02:05+03:30'

let temp: TempDb
let scratch: string
let journal: Db
let tradeId: string
let noteId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0071-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0070.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  tradeId = insertCardBefore0071(journal, makeCard(accountId, { kind: 'TRADE', body: 'Sell under OR-L, no stop', symbol: 'XAUUSD', direction: 'SHORT' })).id
  noteId = insertCardBefore0071(journal, makeCard(accountId, { body: 'Higher low.' })).id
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
const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
const typed = (id: string): unknown[] => {
  const row = journal.prepare('SELECT risk_typed_minor, risk_typed_at FROM cards WHERE id = ?').get(id) as Record<string, unknown>
  return [row.risk_typed_minor, row.risk_typed_at]
}
const set = (id: string, amount: unknown, at: unknown): void => {
  journal.prepare('UPDATE cards SET risk_typed_minor = @amount, risk_typed_at = @at WHERE id = @id').run({ amount, at, id })
}

describe('0071 on a journal that already exists', () => {
  it('is the one after 0070', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0070_plays.sql')
  })

  it('keeps every card as it was, the new columns null', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0071(card))).toEqual(before)
    expect(cards().map((card) => [card.risk_typed_minor, card.risk_typed_at])).toEqual([[null, null], [null, null]])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('a risk typed afterwards — risk_typed_minor and risk_typed_at', () => {
  it('takes an amount above 0 in whole minor units, with its moment, on a #trade only', () => {
    apply()
    set(tradeId, 5_000, AT)
    expect(typed(tradeId)).toEqual([5_000, AT])
    expect(() => { set(noteId, 5_000, AT) }).toThrow(/CHECK constraint failed: risk_typed_only_on_a_trade/)
    for (const amount of [0, -5_000, 50.5]) {
      set(tradeId, null, null)
      expect(() => { set(tradeId, amount, AT) }).toThrow(/CHECK constraint failed: risk_typed_is_money/)
    }
  })

  it('holds the amount and its moment together, and the moment as an instant with an offset', () => {
    apply()
    expect(() => { set(tradeId, 5_000, null) }).toThrow(/CHECK constraint failed: risk_typed_at_goes_with_its_amount/)
    expect(() => { set(tradeId, null, AT) }).toThrow(/CHECK constraint failed: risk_typed_at_goes_with_its_amount/)
    expect(() => { set(tradeId, 5_000, '2026-11-14T14:02:05') }).toThrow(/CHECK constraint failed: risk_typed_at_is_an_instant/)
    expect(() => { set(tradeId, 5_000, 'yesterday+03:30') }).toThrow(/CHECK constraint failed: risk_typed_at_is_an_instant/)
    set(tradeId, 5_000, '2026-11-14T10:32:05Z')
    expect(typed(tradeId)).toEqual([5_000, '2026-11-14T10:32:05Z'])
  })

  it('is final once typed — another amount or moment refused; clearing both, the undo, is the one change let through', () => {
    apply()
    set(tradeId, 5_000, AT)
    expect(() => { set(tradeId, 6_000, AT) }).toThrow(/cards\.risk_typed_minor is final once typed/)
    expect(() => { set(tradeId, 5_000, '2026-11-14T14:02:06+03:30') }).toThrow(/cards\.risk_typed_minor is final once typed/)
    expect(typed(tradeId)).toEqual([5_000, AT])
    // His Q1 (2026-11-14): the window is the writer's (15 s shown + 5 s grace); the schema lets the undo's clear through.
    set(tradeId, null, null)
    expect(typed(tradeId)).toEqual([null, null])
    set(tradeId, 4_500, AT) // blank again: typed again, as after an undo
    expect(typed(tradeId)).toEqual([4_500, AT])
    // An UPDATE that names neither column never meets the trigger: the bin and an edit of the text are as they were.
    journal.prepare("UPDATE cards SET deleted_at = '2026-11-14T14:10:00+03:30', body = 'Sell under OR-L — no stop, risk typed' WHERE id = ?").run(tradeId)
    expect(typed(tradeId)).toEqual([4_500, AT])
  })
})
