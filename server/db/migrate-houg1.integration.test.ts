import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EntryTriggerRowSchema } from '../../shared/schemas/entry-trigger.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { INSTANT, makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { insertCardBefore0079 } from '../test-support/cards-before-0079.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0076 on a journal that already exists** (HOUG-1, D-1024), and the table's guarantees held at the table: raw
 * SQL for every named CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the schema
 * refusing each of the same rows; the frozen trigger; and what a row goes with: the bin keeps it, the card's permanent
 * delete and the account's take it. A trade is seeded BEFORE 0076 applies, so a journal with trades meets it.
 *
 * Red-proof, against this file alone: the trigger's RAISE taken out of 0076 — "holds one answer per position, and
 * refuses every change of it" failed.
 */
const MIGRATION = '0076_houg1.sql'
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

const triggerRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  card_id: cardId, account_id: accountId, entry_trigger: 'LONG_WAIT', answered_at: INSTANT, ...over,
})
const insert = (row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO entry_triggers (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (): unknown => journal.prepare('SELECT COUNT(*) AS n FROM entry_triggers').get()

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0076-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0075.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  cardId = insertCardBefore0079(journal, makeTradeCard(accountId, { mt5_ticket: 'DEAL:1', body: 'بی‌حوصله بودم و وارد شدم.' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0076 on a journal that already exists', () => {
  it('is the one after 0075', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0075_ux10b.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0075_ux10b.sql')
  })

  it('keeps every account, card and table as it was, starts the table empty — never back-filled — and adds one trigger', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE '%entry_trigger%' ORDER BY name").all()
    const triggers = (): unknown => journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name NOT LIKE 'test_%' ORDER BY name").all()
    const before = [listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]
    const triggersBefore = triggers() as { name: string }[]
    apply()
    expect([listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]).toEqual(before)
    expect(count()).toEqual({ n: 0 })
    expect(triggers()).toEqual([...triggersBefore, { name: 'entry_triggers_are_frozen' }].sort((a, b) => a.name.localeCompare(b.name)))
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('entry_triggers — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row, each of the six answers', () => {
    insert(triggerRow())
    expect(journal.prepare('SELECT * FROM entry_triggers').get()).toEqual(triggerRow())
    expect(EntryTriggerRowSchema.safeParse(triggerRow()).success).toBe(true)
  })

  it.each([
    ['entry_trigger_card_is_an_id', { card_id: 'short' }],
    ['entry_trigger_account_is_an_id', { account_id: 'short' }],
    ['entry_trigger_is_a_value', { entry_trigger: 'BORED' }],
    ['entry_trigger_is_a_value', { entry_trigger: 'long_wait' }],
    ['entry_trigger_answered_at_is_an_instant', { answered_at: '2026-11-19 10:00' }],
    ['entry_trigger_answered_at_is_an_instant', { answered_at: '2026-11-19T10:00:00' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert(triggerRow(over)) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
    expect(EntryTriggerRowSchema.safeParse(triggerRow(over)).success).toBe(false)
  })

  it('refuses no answer, a card or an account the journal does not hold', () => {
    expect(() => { insert(triggerRow({ entry_trigger: null })) }).toThrow(/NOT NULL constraint failed: entry_triggers.entry_trigger/)
    expect(() => { insert(triggerRow({ card_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert(triggerRow({ account_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('holds one answer per position, and refuses every change of it', () => {
    insert(triggerRow())
    expect(() => { insert(triggerRow({ entry_trigger: 'BOREDOM' })) }).toThrow(/UNIQUE constraint failed: entry_triggers.card_id/)
    const frozen = /entry_triggers is frozen/
    expect(() => journal.prepare('UPDATE entry_triggers SET entry_trigger = ? WHERE card_id = ?').run('BOREDOM', cardId)).toThrow(frozen)
    expect(() => journal.prepare('UPDATE entry_triggers SET answered_at = answered_at WHERE card_id = ?').run(cardId)).toThrow(frozen)
    expect(journal.prepare('SELECT entry_trigger FROM entry_triggers').get()).toEqual({ entry_trigger: 'LONG_WAIT' })
  })
})

describe('what a row goes with', () => {
  beforeEach(() => {
    apply()
    insert(triggerRow())
    // The repository's delete and restore name every column of today's cards (0079 and on): the journal is brought to
    // the latest migration, as his release does — none after 0076 touches entry_triggers.
    const later = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file > MIGRATION).sort()
    for (const file of later) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    expect(migrateDeliberately(journal, scratch)).toEqual(later)
  })

  it('the bin keeps it, and the card’s restore finds it as it was', () => {
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(count()).toEqual({ n: 1 })
    expect(restoreCard(journal, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT * FROM entry_triggers').get()).toEqual(triggerRow())
  })

  it('the card’s permanent delete takes it', () => {
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(deleteCardPermanently(journal, temp.mediaRoot, cardId)).not.toBeNull()
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the account’s delete takes it, and names no count of its own — it is part of the card', () => {
    const counts = deleteAccount(journal, temp.mediaRoot, accountId)
    expect(counts).not.toBeNull()
    expect(Object.keys(counts ?? {}).some((key) => key.includes('trigger'))).toBe(false)
    expect(count()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
