import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { cardBefore0069, insertCardBefore0069 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0069 on a journal that already exists** (GREEN-4, D-983): one column added, NULL on every row, every other
 * column as it was. The table holds the rule itself: an order type only on a #trade, and only one of the three words.
 * Red-proof, against this file alone: `order_type_only_on_a_trade` dropped from 0069 — a #note took an order type.
 */
const MIGRATION = '0069_green4.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let tradeId: string
let noteId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0069-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0068.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  tradeId = insertCardBefore0069(journal, makeCard(accountId, { kind: 'TRADE', body: 'Sell stop under OR-L', symbol: 'XAUUSD', direction: 'SHORT' })).id
  noteId = insertCardBefore0069(journal, makeCard(accountId, { body: 'Higher low.' })).id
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
const set = (id: string, orderType: unknown): void => {
  journal.prepare('UPDATE cards SET order_type = @orderType WHERE id = @id').run({ orderType, id })
}

describe('0069 on a journal that already exists', () => {
  it('is the one after 0068', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0068_ux8.sql')
  })

  it('keeps every card as it was, the new column null', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0069(card))).toEqual(before)
    expect(cards().map((card) => card.order_type)).toEqual([null, null])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('a #trade’s order type — order_type', () => {
  it('takes MARKET, STOP and LIMIT on a #trade, and goes back to null', () => {
    apply()
    for (const word of ['MARKET', 'STOP', 'LIMIT', null]) {
      set(tradeId, word)
      expect(cards().find((card) => card.id === tradeId)?.order_type).toBe(word)
    }
  })

  it('refuses another word, and any kind but a #trade', () => {
    apply()
    expect(() => { set(tradeId, 'STOP_LIMIT') }).toThrow(/CHECK constraint failed: order_type_is_known/)
    expect(() => { set(tradeId, 'market') }).toThrow(/CHECK constraint failed: order_type_is_known/)
    expect(() => { set(noteId, 'STOP') }).toThrow(/CHECK constraint failed: order_type_only_on_a_trade/)
  })
})
