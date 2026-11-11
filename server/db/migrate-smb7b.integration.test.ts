import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { TradeContextRowSchema } from '../../shared/schemas/trade-context.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { insertCardBefore0065 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0060 on a journal that already exists** (SMB7-B, D-935), and the table's guarantees held at the table: raw
 * SQL for every named CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the schema
 * refusing each of the same rows; the frozen trigger; and what a row goes with: the bin keeps it, the card's permanent
 * delete and the account's take it.
 *
 * Red-proof, against this file alone: the trigger's RAISE taken out of 0060 — "holds one set per trade, and refuses
 * every change of it" failed.
 */
const MIGRATION = '0060_smb7b.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let cardId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const answerRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  card_id: cardId, account_id: accountId, fresh_move: 'YES', volume: 'NO', institutions: 'UNKNOWN', catalyst: 'SKIPPED', strength: 'SKIPPED',
  answered_at: INSTANT, ...over,
})
const insert = (row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO trade_context_answers (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (): unknown => journal.prepare('SELECT COUNT(*) AS n FROM trade_context_answers').get()

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0060-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0059.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  cardId = insertCardBefore0065(journal, makeCard(accountId, { body: 'روز هفتم بود و باز هم وارد شدم.' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0060 on a journal that already exists', () => {
  it('is the one after 0059', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0059_mentor1a.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0059_mentor1a.sql')
  })

  it('keeps every account, card and table as it was, starts the table empty — never back-filled — and adds one trigger', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE '%trade_context%' ORDER BY name").all()
    const before = [listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]
    apply()
    expect([listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]).toEqual(before)
    expect(count()).toEqual({ n: 0 })
    expect(journal.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type = 'trigger' AND name NOT LIKE 'test_%' ORDER BY name").all()).toEqual([
      { name: 'lesson_impression_is_append_only', tbl_name: 'lesson_impressions' },
      { name: 'trade_context_answers_are_frozen', tbl_name: 'trade_context_answers' },
    ])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('trade_context_answers — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row — «نمی‌دانم» and a skip stored as such', () => {
    insert(answerRow())
    expect(journal.prepare('SELECT * FROM trade_context_answers').get()).toEqual(answerRow())
    expect(TradeContextRowSchema.safeParse(answerRow()).success).toBe(true)
  })

  it.each([
    ['trade_context_card_is_an_id', { card_id: 'short' }],
    ['trade_context_account_is_an_id', { account_id: 'short' }],
    ['trade_context_fresh_move_is_a_value', { fresh_move: 'MAYBE' }],
    ['trade_context_volume_is_a_value', { volume: 'yes' }],
    ['trade_context_institutions_is_a_value', { institutions: '' }],
    ['trade_context_catalyst_is_a_value', { catalyst: 'NULL' }],
    ['trade_context_strength_is_a_value', { strength: 'SKIP' }],
    ['trade_context_answered_at_is_an_instant', { answered_at: '2026-11-04 10:00' }],
    ['trade_context_answered_at_is_an_instant', { answered_at: '2026-11-04T10:00:00' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert(answerRow(over)) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
    expect(TradeContextRowSchema.safeParse(answerRow(over)).success).toBe(false)
  })

  it('refuses an unanswered question, a card or an account the journal does not hold', () => {
    expect(() => { insert(answerRow({ strength: null })) }).toThrow(/NOT NULL constraint failed: trade_context_answers.strength/)
    expect(() => { insert(answerRow({ card_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert(answerRow({ account_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('refuses, in the schema, an answer after a skip — a skip skips the rest; the table holds each value alone (scope-warden)', () => {
    insert(answerRow({ fresh_move: 'SKIPPED', volume: 'YES' }))
    expect(TradeContextRowSchema.safeParse(answerRow({ fresh_move: 'SKIPPED', volume: 'YES' })).success).toBe(false)
  })

  it('holds one set per trade, and refuses every change of it', () => {
    insert(answerRow())
    expect(() => { insert(answerRow({ fresh_move: 'NO' })) }).toThrow(/UNIQUE constraint failed: trade_context_answers.card_id/)
    const frozen = /trade_context_answers is frozen/
    expect(() => journal.prepare('UPDATE trade_context_answers SET volume = ? WHERE card_id = ?').run('YES', cardId)).toThrow(frozen)
    expect(() => journal.prepare('UPDATE trade_context_answers SET answered_at = answered_at WHERE card_id = ?').run(cardId)).toThrow(frozen)
    expect(journal.prepare('SELECT volume FROM trade_context_answers').get()).toEqual({ volume: 'NO' })
  })
})

describe('what a row goes with', () => {
  beforeEach(() => {
    apply()
    insert(answerRow())
  })

  it('the bin keeps it, and the card’s restore finds it as it was', () => {
    migrateDeliberately(journal) // the bin is the latest journal's: it reads every cards column since (0065's show_on_chart)
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(count()).toEqual({ n: 1 })
    expect(restoreCard(journal, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT * FROM trade_context_answers').get()).toEqual(answerRow())
  })

  it('the card’s permanent delete takes it', () => {
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(deleteCardPermanently(journal, temp.mediaRoot, cardId)).not.toBeNull()
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the account’s delete takes it, and names no count of its own — it is part of the card', () => {
    // The delete is the latest journal's: its counts read every table since (0062's routines). The cascade is the schema's.
    migrateDeliberately(journal)
    const counts = deleteAccount(journal, temp.mediaRoot, accountId)
    expect(counts).not.toBeNull()
    expect(Object.keys(counts ?? {}).some((key) => key.includes('context_answer'))).toBe(false)
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
