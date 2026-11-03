import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount, listAccounts } from '../repository/accounts.ts'
import { CARD_COLUMNS_OF_0057, cardBefore0057, insertCardBefore0057 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeImage, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0057 on a journal that already exists** (LIVE-1 and AMENDMENT A) — the seventh rebuild of `cards`, so the
 * whole journal is held to what it was: every column of every card, every row of every table that points at `cards`,
 * every index; the references working through the rebuilt table; and the three new columns' rules held at the table, in
 * raw SQL as a restore writes. Red-proofs, each against this file alone: a column left out of the copy (the cards red);
 * an index not recreated (the index list red); `live_of_card_id` SET NULL instead of CASCADE (the cascade case red).
 */
const MIGRATION = '0057_live1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-02'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
const ids: Record<'analysis' | 'plan' | 'trade' | 'result' | 'binned', string> = { analysis: '', plan: '', trade: '', result: '', binned: '' }

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}
/** The tables that point at `cards(id)` — read from the schema, so one added later is held here too. */
const referring = (): string[] =>
  (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name <> 'cards' AND sql LIKE '%REFERENCES cards%' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
const rowsOf = (table: string): unknown[] => journal.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()
const cardRows = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
const indexes = (): string[] =>
  (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND name NOT LIKE 'sqlite_autoindex%' ORDER BY name").all() as { name: string }[]).map((row) => row.name)

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0057-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0056.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal) // the trade names XAUUSD: its account needs the definition (0027)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  // A day's chain — analysis → plan → trade → result — every link column holding a value, and a card in the bin.
  ids.analysis = insertCardBefore0057(journal, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { day: DAY, sort_index: 0 })).id
  ids.plan = insertCardBefore0057(journal, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: DAY, sort_index: 1, analysis_card_id: ids.analysis, symbol: null, direction: null, entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: null, risk_pct_bp: null, risk_input_mode: null })).id
  ids.trade = insertCardBefore0057(journal, makeTradeCard(accountId, { day: DAY, sort_index: 2, from_plan_card_id: ids.plan, body: 'Long from the sweep.' })).id
  ids.result = insertCardBefore0057(journal, makeResultCard(accountId, { day: DAY, sort_index: 3, settles_card_id: ids.trade })).id
  ids.binned = insertCardBefore0057(journal, makeCardOfKind(accountId, CARD_KINDS.NOTE, { day: DAY, sort_index: 4, deleted_at: INSTANT })).id
  insert('card_images', { ...makeImage(ids.trade) })
  insert('card_images', { ...makeImage(ids.binned, { sort_index: 0 }) })
  for (const [seq, id] of Object.values(ids).entries()) {
    insert('card_revisions', { card_id: id, at: '2026-11-02T06:30:00Z', actor: 'owner', changes: '[]', images_added: '[]', images_removed: '[]', seq: 0 })
    if (seq === 2) insert('card_revisions', { card_id: id, at: '2026-11-02T10:51:00Z', actor: 'owner', changes: JSON.stringify([{ field: 'body', from: '', to: 'Long from the sweep.' }]), images_added: '[]', images_removed: '[]', seq: 1 })
  }
  insert('breakout_snapshots', { card_id: ids.trade, account_id: accountId, as_of: INSTANT })
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0057 on a journal that already exists', () => {
  it('is the one after 0056', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0056_sigc.sql')
  })

  it('keeps every account, every column of every card, and every row of every table that points at cards — a card gains three NULL columns', () => {
    const before = { accounts: listAccounts(journal), cards: cardRows(), tables: Object.fromEntries(referring().map((table) => [table, rowsOf(table)])) }
    expect(Object.values(before.tables).flat().length).toBeGreaterThan(0)
    apply()
    expect(listAccounts(journal)).toEqual(before.accounts)
    const after = cardRows()
    expect(after.map((card) => cardBefore0057(card))).toEqual(before.cards)
    for (const card of after) for (const column of CARD_COLUMNS_OF_0057) expect(card[column], `${String(card.id)}.${column}`).toBeNull()
    expect(Object.fromEntries(referring().map((table) => [table, rowsOf(table)]))).toEqual(before.tables)
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('has every index back, the ticket index still partial and unique, and one on each new link', () => {
    const before = indexes()
    apply()
    expect(indexes()).toEqual([...before, 'idx_cards_attached_to', 'idx_cards_live_of', 'idx_cards_live_revision'].sort())
    const ticket = journal.prepare("SELECT sql FROM sqlite_master WHERE name = 'idx_cards_ticket'").get() as { sql: string }
    expect(ticket.sql).toMatch(/UNIQUE INDEX[\s\S]*WHERE mt5_ticket IS NOT NULL\s+AND deleted_at IS NULL/)
  })

  it('leaves every reference working through the rebuilt table — the account takes everything, a plan’s delete cuts its links', () => {
    apply()
    journal.prepare('DELETE FROM cards WHERE id = ?').run(ids.plan) // a permanent delete, as the bin's at zero
    expect(journal.prepare('SELECT from_plan_card_id FROM cards WHERE id = ?').get(ids.trade)).toEqual({ from_plan_card_id: null })
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    for (const table of ['cards', ...referring()]) expect(rowsOf(table), table).toEqual([])
  })
})

describe('the three new columns, held at the table', () => {
  const raw = (id: string, kind: string, more: Record<string, unknown> = {}): void =>
    insert('cards', { id, account_id: accountId, day: DAY, kind, occurred_at: `${DAY}T14:21:00+03:30`, body: '', sort_index: 9, created_at: '2026-11-02T10:51:00Z', updated_at: '2026-11-02T10:51:00Z', ...more })
  const refusedBy = (name: string): RegExp => new RegExp(`CHECK constraint failed: ${name}`)
  const live = '00000000-0000-4000-8000-00000000a001'

  it('takes a #live of a trade, drawn under it, with the revision it was born from', () => {
    apply()
    const revision = (journal.prepare('SELECT id FROM card_revisions WHERE card_id = ? ORDER BY seq DESC').get(ids.trade) as { id: number }).id
    raw(live, 'LIVE', { live_of_card_id: ids.trade, attached_to_card_id: ids.trade, live_revision_id: revision })
    expect(journal.prepare('SELECT kind, live_of_card_id, live_revision_id FROM cards WHERE id = ?').get(live)).toEqual({ kind: 'LIVE', live_of_card_id: ids.trade, live_revision_id: revision })
  })

  it('refuses a #live of nothing, a moment on another kind, a #live drawn under another card, a card under itself, a revision on another kind', () => {
    apply()
    expect(() => { raw(live, 'LIVE') }).toThrow(refusedBy('live_of_is_on_a_live_exactly'))
    expect(() => { raw(live, 'NOTE', { live_of_card_id: ids.trade }) }).toThrow(refusedBy('live_of_is_on_a_live_exactly'))
    expect(() => { raw(live, 'LIVE', { live_of_card_id: ids.trade, attached_to_card_id: ids.analysis }) }).toThrow(refusedBy('live_nests_only_under_its_trade'))
    expect(() => { raw(live, 'NOTE', { attached_to_card_id: live }) }).toThrow(refusedBy('attached_to_another_card'))
    expect(() => { raw(live, 'NOTE', { live_revision_id: 1 }) }).toThrow(refusedBy('live_revision_only_on_a_live'))
  })

  it('takes a trade’s #live with it when the trade is destroyed, and leaves a card he drew under it standing on its own', () => {
    apply()
    raw(live, 'LIVE', { live_of_card_id: ids.trade, attached_to_card_id: ids.trade })
    const note = '00000000-0000-4000-8000-00000000a002'
    raw(note, 'NOTE', { attached_to_card_id: ids.trade })
    journal.prepare('DELETE FROM cards WHERE id = ?').run(ids.trade)
    expect(journal.prepare('SELECT id FROM cards WHERE id = ?').get(live)).toBeUndefined()
    expect(journal.prepare('SELECT attached_to_card_id FROM cards WHERE id = ?').get(note)).toEqual({ attached_to_card_id: null })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
