import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount } from '../repository/accounts.ts'
import { insertCardBefore0087 } from '../test-support/cards-before-0087.ts'
import { makeAccount, makeCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0087 on a journal that already exists** (DAY-PIN-1, D-1117): one nullable column and one partial UNIQUE index —
 * no row moved or rewritten — and what the table itself holds, by raw SQL: a restore inserts rows directly, so "at most two
 * tacked cards an account's day" is the index's, never only the route's.
 *
 * Red-proofs, each against this file alone: the index without its `deleted_at` clause ("a card in the bin frees its place");
 * the index without `account_id`, and without `day` ("two days, two accounts"); the index not UNIQUE ("a third"); the CHECK
 * widened to 3; a back-fill. Not red-proofable, said: the CHECK's `typeof` — the column's INTEGER affinity stores whatever equals
 * 1 or 2 as that integer, so nothing but the two integers can pass `IN (1, 2)` (data-integrity-reviewer's probe).
 */
const MIGRATION = '0087_day_tack.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-23'
const AT = '2026-11-23T14:00:00+03:30'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0087-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0086.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-25K' })).id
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
const note = (more: Record<string, unknown> = {}): string =>
  insertCardBefore0087(journal, makeCard(accountId, { id: testId('note'), kind: 'NOTE', timeframe: null, day: DAY, ...more })).id
const tack = (id: string, place: unknown): void => { journal.prepare('UPDATE cards SET day_tack = ? WHERE id = ?').run(place, id) }
const bin = (id: string): void => { journal.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run(AT, id) }
const placeOf = (id: string): unknown => (journal.prepare('SELECT day_tack FROM cards WHERE id = ?').get(id) as { day_tack: unknown }).day_tack
const tables = (): string[] => (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
const everything = (): Record<string, unknown[]> =>
  Object.fromEntries(tables().filter((table) => table !== 'schema_migrations').map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()])) // unordered: some are WITHOUT ROWID, and one read of a table nobody writes is like the next

const TAKEN = /UNIQUE constraint failed: cards\.account_id, cards\.day, cards\.day_tack/
const NO_PLACE = /CHECK constraint failed: card_day_tack_is_a_place/

describe('0087 on a journal that already exists', () => {
  it('is the one after 0086', () => {
    expect(BEFORE.at(-1)).toBe('0086_exec_sent1.sql')
  })

  it('adds the column, NULL on every row — live, binned, of any kind — and moves or rewrites nothing in any table', () => {
    note()
    bin(note())
    insertCardBefore0087(journal, makeTradeCard(accountId, { id: testId('trade'), day: DAY, symbol: null, direction: null, entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: null }))
    const [names, before] = [tables(), everything()]

    apply()

    expect(tables()).toEqual(names)
    expect(everything()).toEqual({ ...before, cards: before.cards?.map((row) => ({ ...(row as object), day_tack: null })) })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    const index = journal.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_cards_day_tack'").get() as { sql: string }
    expect(index.sql.replaceAll(/\s+/g, ' ')).toBe('CREATE UNIQUE INDEX idx_cards_day_tack ON cards(account_id, day, day_tack) WHERE day_tack IS NOT NULL AND deleted_at IS NULL')
  })
})

describe('what the table holds', () => {
  beforeEach(apply)

  it('takes 1 or 2, a whole number — nothing else', () => {
    const card = note()
    expect(() => { tack(card, 1) }).not.toThrow()
    expect(() => { tack(card, 2) }).not.toThrow()
    for (const wrong of [0, 3, -1, 1.5, 'one', Buffer.from('1')]) expect(() => { tack(card, wrong) }, String(wrong)).toThrow(NO_PLACE)
    expect(placeOf(card)).toBe(2)
    expect(() => { tack(card, null) }).not.toThrow()
  })

  it('a third live tack in a day cannot be written, whichever place it names', () => {
    tack(note(), 1)
    tack(note(), 2)
    const third = note()
    expect(() => { tack(third, 1) }).toThrow(TAKEN)
    expect(() => { tack(third, 2) }).toThrow(TAKEN)
    expect(placeOf(third)).toBeNull()
  })

  it('a card in the bin frees its place and keeps its value', () => {
    const [gone, next] = [note(), note()]
    tack(gone, 1)
    bin(gone)
    expect(() => { tack(next, 1) }).not.toThrow()
    expect([placeOf(gone), placeOf(next)]).toEqual([1, 1])
    // And the index refuses the naive un-delete: the restore must clear or re-place it first.
    expect(() => { journal.prepare('UPDATE cards SET deleted_at = NULL WHERE id = ?').run(gone) }).toThrow(TAKEN)
  })

  it('two days hold two each, and two accounts', () => {
    const other = createAccount(journal, makeAccount({ name: 'WSF' })).id
    for (const day of [DAY, '2026-11-24']) for (const place of [1, 2]) tack(note({ day }), place)
    for (const place of [1, 2]) tack(insertCardBefore0087(journal, makeCard(other, { id: testId('note'), kind: 'NOTE', timeframe: null, day: DAY })).id, place)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM cards WHERE day_tack IS NOT NULL').get()).toEqual({ n: 6 })
  })

  it('goes with its card’s account', () => {
    tack(note(), 1)
    migrateDeliberately(journal) // today's delete code runs on today's schema: it counts 0088's pauses too
    deleteAccount(journal, temp.mediaRoot, accountId)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
  })
})
