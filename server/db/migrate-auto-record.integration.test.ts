import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, DEFAULT_GUARD_THRESHOLDS, GuardSettingsRowSchema, GuardSettingsSchema } from '../../shared/schemas/guard-settings.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { listRemovedTickets } from '../repository/card-batch.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { listAllDeletedTickets } from '../repository/deleted-tickets.ts'
import { getGuardSettings, saveGuardSettings } from '../repository/guard-settings.ts'
import { cardBefore0023, INSTANT, makeAccount, makeCard, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0022 against a journal that already holds thresholds and cards** (5L-B), and its guarantees held at the
 * table: raw SQL for every CHECK, each named, because a restore inserts rows directly (D-087).
 *
 * 0022 is one `ALTER TABLE … ADD COLUMN` and one `CREATE TABLE`. What must hold: every value a row already had is still
 * there, an existing thresholds row is switched ON, the new table starts empty and goes with its account — and a card
 * destroyed for good leaves its ticket behind, in the same transaction as the destroy.
 *
 * Red-proofs, each run against this file alone (six): a DEFAULT in the migration that differs from
 * `DEFAULT_GUARD_SETTINGS`; `auto_record_is_a_switch` left out; `auto_record` missing from the repository's list; the
 * ticket not kept by the destroy; the ticket kept for a card that was never destroyed (the destroy refused);
 * `deleted_ticket_is_namespaced` left out — each turned a case below red.
 */
const MIGRATION = '0022_auto_record.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-10-12T12:16:38+03:30'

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

describe('0022 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0022-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0021.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('is the one after 0021, and 0023 the one after it', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0021_pyramids.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0023_trade_review.sql')
  })

  /** His journal at 0021: thresholds he saved, a trade the sync wrote, a note. */
  it('keeps every threshold and every card, switches the row on, and starts with no destroyed ticket', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 53_196_379 }))
    const thresholds = {
      account_id: account.id, no_stop_seconds: 45, revenge_minutes: null, max_trades_per_day: 4, allowed_from_minute: 540, allowed_to_minute: 1_260,
      drawdown_max_bp: 250, budget_bp: 150, lock_trigger_bp: 250, lock_level_bp: 125, rollover_minute: 1_435, max_adds: 1, updated_at: INSTANT,
    }
    insert(journal, 'account_guard_settings', thresholds)
    // Raw SQL, without 0023's columns: the repository names them, and a journal at 0021 does not have them yet.
    for (const card of [makeTradeCard(account.id, { mt5_ticket: 'DEAL:341997839' }), makeCard(account.id)]) insert(journal, 'cards', cardBefore0023(card))
    const allCards = (): unknown[] => journal.prepare('SELECT * FROM cards ORDER BY id').all()
    const cards = allCards()
    const before = listAccounts(journal)

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(listAccounts(journal)).toEqual(before)
    // Raw SQL: the repository names 0033's columns, and a journal at 0022 does not have them yet.
    expect(journal.prepare('SELECT * FROM account_guard_settings').all()).toEqual([{ ...thresholds, auto_record: 1 }])
    expect(cards).toHaveLength(2)
    expect(allCards()).toEqual(cards)
    expect(listAllDeletedTickets(journal)).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })

  /** One value, two places: what 0022 back-fills is what an account with no row is recorded by. */
  it('back-fills exactly the default the code holds', () => {
    const account = createAccount(journal, makeAccount())
    insert(journal, 'account_guard_settings', { account_id: account.id, updated_at: INSTANT })
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    migrateDeliberately(journal, scratch)
    expect(journal.prepare('SELECT auto_record FROM account_guard_settings').get()).toEqual({ auto_record: DEFAULT_GUARD_SETTINGS.auto_record })
    expect(DEFAULT_GUARD_SETTINGS.auto_record).toBe(1)
  })
})

describe('auto_record', () => {
  it('round-trips on and off, and an account with no row is on', () => {
    const account = createAccount(temp.db, makeAccount())
    expect(getGuardSettings(temp.db, account.id).auto_record).toBe(1)
    for (const auto_record of [0, 1] as const) {
      const mine = { ...DEFAULT_GUARD_SETTINGS, auto_record }
      expect(saveGuardSettings(temp.db, account.id, mine, INSTANT)).toEqual(mine)
    }
  })

  it.each([[2], [-1], [0.5], ['on']])('is refused at the table as %o, by auto_record_is_a_switch', (auto_record) => {
    const row = { account_id: createAccount(temp.db, makeAccount()).id, ...DEFAULT_GUARD_THRESHOLDS, updated_at: INSTANT, auto_record }
    expect(() => { insert(temp.db, 'account_guard_settings', row) }).toThrow(refusedBy('auto_record_is_a_switch'))
  })

  it('is never null at the table', () => {
    const row = { account_id: createAccount(temp.db, makeAccount()).id, ...DEFAULT_GUARD_THRESHOLDS, updated_at: INSTANT, auto_record: null }
    expect(() => { insert(temp.db, 'account_guard_settings', row) }).toThrow(/NOT NULL constraint failed/)
  })

  it('is refused by the schema for the same values, defaults on a row from before 0022, and is never left out of a save', () => {
    const ok = (auto_record: unknown) => GuardSettingsSchema.safeParse({ ...DEFAULT_GUARD_SETTINGS, auto_record }).success
    expect([ok(2), ok(-1), ok(null), ok(true), ok(0), ok(1)]).toEqual([false, false, false, false, true, true])
    const before0022 = Object.fromEntries(Object.entries({ account_id: testId('account'), ...DEFAULT_GUARD_SETTINGS, updated_at: INSTANT }).filter(([key]) => key !== 'auto_record'))
    expect(GuardSettingsRowSchema.parse(before0022).auto_record).toBe(1)
    expect(GuardSettingsSchema.safeParse(before0022).success).toBe(false)
  })
})

describe('a destroyed card’s ticket', () => {
  const ROW = { kind: 'TRADE', mt5_ticket: 'DEAL:342040905', card_id: testId('card'), deleted_at: AT }
  const row = (values: Record<string, unknown> = {}): void => {
    insert(temp.db, 'deleted_card_tickets', { account_id: createAccount(temp.db, makeAccount()).id, ...ROW, ...values })
  }

  it('is kept by the destroy, with the card’s kind, its id and the instant he deleted it — and is what a sync is told', () => {
    const account = createAccount(temp.db, makeAccount())
    const trade = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040905' }), { by: 'owner' })
    deleteCard(temp.db, trade.id, AT)
    expect(listAllDeletedTickets(temp.db)).toEqual([]) // a deleted card is still its own record
    expect(listRemovedTickets(temp.db, account.id)).toMatchObject([{ id: trade.id, mt5_ticket: 'DEAL:342040905', deleted_at: AT }])

    expect(deleteCardPermanently(temp.db, temp.mediaRoot, trade.id)).toEqual({ images: 0 })
    expect(listAllDeletedTickets(temp.db)).toEqual([{ account_id: account.id, kind: 'TRADE', mt5_ticket: 'DEAL:342040905', card_id: trade.id, deleted_at: AT }])
    expect(listRemovedTickets(temp.db, account.id)).toEqual([{ id: trade.id, kind: 'TRADE', mt5_ticket: 'DEAL:342040905', deleted_at: AT, destroyed: true }])
  })

  it('is not kept for a card with no ticket, for a live card the destroy refuses, or for a card he restored', () => {
    const account = createAccount(temp.db, makeAccount())
    const note = createCard(temp.db, makeCard(account.id), { by: 'owner' })
    deleteCard(temp.db, note.id, AT)
    deleteCardPermanently(temp.db, temp.mediaRoot, note.id)

    const live = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040906' }), { by: 'owner' })
    expect(deleteCardPermanently(temp.db, temp.mediaRoot, live.id)).toBeNull()

    const back = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040907' }), { by: 'owner' })
    deleteCard(temp.db, back.id, AT)
    restoreCard(temp.db, back.id)

    expect(listAllDeletedTickets(temp.db)).toEqual([])
    expect(listRemovedTickets(temp.db, account.id)).toEqual([])
  })

  /** His own tick in the day sync wrote the deal again; he deleted and destroyed that card too. One row, the newer card's. */
  it('is replaced when the same ticket is destroyed a second time', () => {
    const account = createAccount(temp.db, makeAccount())
    const later = '2026-10-13T09:00:00+03:30'
    const ids = [AT, later].map((deletedAt) => {
      const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:342040905' }), { by: 'owner' })
      deleteCard(temp.db, card.id, deletedAt)
      deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
      return card.id
    })
    expect(listAllDeletedTickets(temp.db)).toEqual([{ account_id: account.id, kind: 'TRADE', mt5_ticket: 'DEAL:342040905', card_id: ids[1], deleted_at: later }])
  })

  it('takes one ticket once per kind, as the ticket index holds it', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'deleted_card_tickets', { account_id: account.id, ...ROW })
    expect(() => { insert(temp.db, 'deleted_card_tickets', { account_id: account.id, ...ROW, kind: 'RESULT' }) }).not.toThrow()
    expect(() => { insert(temp.db, 'deleted_card_tickets', { account_id: account.id, ...ROW }) }).toThrow(/UNIQUE constraint failed: deleted_card_tickets/)
  })

  it.each([
    ['deleted_ticket_kind_is_a_kind_id', { kind: 'trade' }],
    ['deleted_ticket_kind_is_a_kind_id', { kind: '' }],
    ['deleted_ticket_is_namespaced', { mt5_ticket: '342040905' }],
    ['deleted_ticket_is_namespaced', { mt5_ticket: 'DEAL:12a' }],
    ['deleted_ticket_is_namespaced', { mt5_ticket: 'DEAL:0' }],
    ['deleted_ticket_card_id_is_not_empty', { card_id: '' }],
    ['deleted_ticket_deleted_at_is_an_instant', { deleted_at: '2026-10-12T12:16:38' }],
  ])('is refused by %s', (constraint, values) => {
    expect(() => { row(values) }).toThrow(refusedBy(constraint))
  })

  it('does not exist without its account, and goes with it', () => {
    expect(() => { insert(temp.db, 'deleted_card_tickets', { account_id: testId('ghost'), ...ROW }) }).toThrow(/FOREIGN KEY/)
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'deleted_card_tickets', { account_id: account.id, ...ROW })
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(listAllDeletedTickets(temp.db)).toEqual([])
  })
})
