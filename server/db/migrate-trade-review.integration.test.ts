import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { listAccounts, createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { cardBefore0023, cardBefore0024, INSTANT, makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0023 against a journal that already holds cards** (session 6), and its guarantees held at the table: raw
 * SQL for every CHECK, each by name, because a restore inserts rows directly (D-087).
 *
 * 0023 is five `ALTER TABLE cards ADD COLUMN`. What must hold: every value a card already had is still there, all five
 * are NULL on every card that existed — blank, never "no" — the table is not rebuilt, and what he then decides goes in
 * and comes back exactly, the two lists as JSON text in the table and as values on the card.
 *
 * Red-proofs, each run against this file alone (five): `setup_only_on_a_trade` left out; `checklist_is_a_json_object`
 * left out; `adherence_is_known` widened; `rowOfCard` not used by the UPDATE (the list reached the driver as an
 * object); `cardOfRow` not used by a read (the list came back as text) — each turned a case below red.
 */
const MIGRATION = '0023_trade_review.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NEW = ['setup_id', 'checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket'] as const

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0023 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0023-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0022.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  // It was the last until 0024 (EXIT-PRICE part 1); `migrate-result-exit` now holds which is last.
  it('is the one after 0022, and the one before 0024', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0022_auto_record.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0024_result_exit.sql')
  })

  /** His journal at 0022: a trade the recorder wrote, a trade he typed, a note. */
  it('keeps every card exactly, leaves all five blank on each, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 96_938 }))
    const cards = [
      makeTradeCard(account.id, { mt5_ticket: 'DEAL:341997839', pyramid_id: 'DEAL:341997839', leg_index: 1, body: '' }),
      makeTradeCard(account.id, { body: 'Took the sweep.' }),
      makeCard(account.id),
    ]
    for (const card of cards) insert(journal, 'cards', cardBefore0023(card))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = { accounts: listAccounts(journal), root: rootPage() }

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect({ accounts: listAccounts(journal), root: rootPage() }).toEqual(before)
    // The fixtures hold null in all five, so equality is "every old value kept, every new column blank". The raw row,
    // not `getCard`: this journal stops at 0023, and the repository's column list has gone on to 0024's.
    for (const card of cards) expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual(cardBefore0024(card))
    for (const column of NEW) expect(journal.prepare(`SELECT COUNT(*) AS answered FROM cards WHERE ${column} IS NOT NULL`).get()).toEqual({ answered: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('what he decides about a trade, at the table', () => {
  const his = { setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'] } as const
  const asHis = () => ({ ...his, checklist_answers: { ...his.checklist_answers }, mistake_tags: [...his.mistake_tags] })

  it('goes in with a create and comes back exactly — the two lists as JSON text in the table', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { ...asHis(), mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7' }), { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listAllCards(temp.db)).toEqual([card])
    expect(temp.db.prepare('SELECT checklist_answers, mistake_tags, typeof(mistake_tags) AS held FROM cards WHERE id = ?').get(card.id)).toEqual({
      checklist_answers: '{"1":"YES","3":"NO"}', mistake_tags: '["CHASED","MOVED_STOP"]', held: 'text',
    })
  })

  it('goes in with a patch, is cleared by null, and leaves every other column as it was', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7' }), { by: 'owner' })
    const answered = updateCard(temp.db, card.id, asHis(), INSTANT, { by: 'owner' })
    expect(answered).toEqual({ ...card, ...his })
    expect(getCard(temp.db, card.id)).toEqual({ ...card, ...his })

    const cleared = updateCard(temp.db, card.id, { checklist_answers: null, mistake_tags: null, plan_adherence: null }, INSTANT, { by: 'owner' })
    expect(cleared).toEqual({ ...card, setup_id: 'SP2L@1.0' })
    expect(temp.db.prepare('SELECT checklist_answers, mistake_tags FROM cards WHERE id = ?').get(card.id)).toEqual({ checklist_answers: null, mistake_tags: null })
  })

  it('never lets a patch move the position a card’s deal opened', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:7' }), { by: 'owner' })
    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const forged = { body: 'edited', mt5_position_ticket: 'POSITION:8' } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, card.id, forged, INSTANT, { by: 'owner' })).toMatchObject({ body: 'edited', mt5_position_ticket: 'POSITION:7' })
    expect(getCard(temp.db, card.id)?.mt5_position_ticket).toBe('POSITION:7')
  })
})

describe('0023’s CHECKs, by name', () => {
  const tradeRow = (accountId: string, more: Record<string, unknown>) => ({ ...cardBefore0023(makeTradeCard(accountId)), ...more })
  const noteRow = (accountId: string, more: Record<string, unknown>) => ({ ...cardBefore0023(makeCard(accountId, { kind: 'NOTE', timeframe: null })), ...more })

  it.each([
    ['setup_on_a_trade_or_a_plan', { setup_id: 'NONE' }], // `setup_only_on_a_trade` until 0030 let a #plan name one; a note still may not
    ['checklist_only_on_a_trade', { setup_id: null, checklist_answers: '{"1":"YES"}' }],
    ['adherence_only_on_a_trade', { plan_adherence: 'YES' }],
    ['mistakes_only_on_a_trade', { mistake_tags: '["CHASED"]' }],
    ['position_ticket_only_on_a_trade', { mt5_position_ticket: 'POSITION:7' }],
  ])('%s: a card that is not a trade holds none of them', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => { insert(temp.db, 'cards', noteRow(account.id, more)) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['setup_id_is_an_id', { setup_id: '' }],
    ['checklist_is_a_json_object', { setup_id: 'SP2L@1.0', checklist_answers: 'yes to all' }],
    ['checklist_is_a_json_object', { setup_id: 'SP2L@1.0', checklist_answers: '["YES"]' }],
    ['checklist_is_a_json_object', { setup_id: 'SP2L@1.0', checklist_answers: '{}' }],
    ['checklist_has_its_setup', { checklist_answers: '{"1":"YES"}' }],
    ['adherence_is_known', { plan_adherence: 'MOSTLY' }],
    ['adherence_is_known', { plan_adherence: 'yes' }],
    ['mistakes_is_a_json_array', { mistake_tags: 'CHASED' }],
    ['mistakes_is_a_json_array', { mistake_tags: '{"CHASED":true}' }],
    ['mistakes_is_a_json_array', { mistake_tags: '[]' }],
    ['position_ticket_is_a_position', { mt5_position_ticket: 'DEAL:7' }],
    ['position_ticket_is_a_position', { mt5_position_ticket: 'POSITION:7x' }],
    ['position_ticket_is_a_position', { mt5_position_ticket: 'POSITION:0' }],
  ])('%s refuses %j on a trade', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => { insert(temp.db, 'cards', tradeRow(account.id, more)) }).toThrow(refusedBy(constraint))
  })

  it('takes a trade with all five blank, and one with all five set', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'cards', tradeRow(account.id, {}))
    insert(temp.db, 'cards', tradeRow(account.id, {
      id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', setup_id: 'SP2L@1.0', checklist_answers: '{"1":"YES"}', plan_adherence: 'NO', mistake_tags: '["CHASED"]', mt5_position_ticket: 'POSITION:7',
    }))
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM cards').get()).toEqual({ rows: 2 })
  })
})
