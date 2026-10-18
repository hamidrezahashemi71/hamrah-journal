import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CardSchema } from '../../shared/schemas/card.ts'
import type { ExcursionFacts } from '../../shared/schemas/excursion-facts.ts'
import { createAccount } from '../repository/accounts.ts'
import { fillExcursions } from '../repository/card-excursion.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { deleteCard, getCardInAnyState } from '../repository/deleted-cards.ts'
import { cardBefore0026, cardBefore0028 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0026 against a journal that already holds trades** (EXIT-PRICE part 2, D-474 …), and its guarantees
 * held at the table: raw SQL for every CHECK, each by name, because a restore inserts rows directly (D-087).
 *
 * 0026 is four `ALTER TABLE cards ADD COLUMN`. What must hold: every value a card already had is still there, all
 * four are NULL on every card that existed — not read, never zero — the table is not rebuilt, and a reading then goes
 * in once and comes back exactly.
 *
 * Red-proofs, each run against this file alone: `excursion_has_both_extremes` left out; `excursion_is_metatraders`
 * left out; `excursion_timeframe_is_known` widened by `'M5'`; the four taken out of `NEVER_UPDATED` (the forged patch
 * moved the levels); `IS NULL` left out of the fill's UPDATE (the second reading replaced the first);
 * `assertExcursionIsWhole` left out of `CardSchema` (the schema took a half reading the table refuses).
 */
const MIGRATION = '0026_trade_excursion.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NEW = ['mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe'] as const

/** The fixture's long from 4394.12: it reached 4401.80, dipped to 4391.05, and was closed at 4398.36 on average. */
const READ: ExcursionFacts = { mfe_price_scaled: 440_180, mae_price_scaled: 439_105, avg_exit_price_scaled: 439_836, excursion_timeframe: 'M1' }
const TICKET = 'DEAL:342131872'
const LATER = '2026-10-12T12:16:38+03:30'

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
/** A fixture as the table binds it: the two JSON columns are null on every card here, so the row is the card. */
const tradeRow = (accountId: string, more: Record<string, unknown>) => ({ ...makeTradeCard(accountId, { mt5_ticket: TICKET }), ...more })

describe('0026 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0026-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0025.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  /**
   * **Rewritten in INSTR-1.** It asserted 0026 was the LAST migration, which stopped being so when 0027 was added;
   * that claim is now 0027's own test's. What is 0026's is its place: straight after 0025, and straight before 0027 —
   * the rebuild of `cards` that copies these four columns by name.
   */
  it('is the one after 0025, and the one 0027 follows', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0025_card_author_and_copy.sql')
    expect(all[BEFORE.length]).toBe(MIGRATION)
    expect(all[BEFORE.length + 1]).toBe('0027_instruments_per_account.sql')
  })

  /** His journal at 0025: a synced trade with the result that settles it, a trade he typed, and a note. */
  it('keeps every card exactly, leaves all four blank on each, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo' }))
    const trade = makeTradeCard(account.id, { mt5_ticket: TICKET, mt5_broker_time: '2026-10-06T11:35:33', body: '' })
    const cards = [
      trade,
      makeResultCard(account.id, { mt5_ticket: 'DEAL:342133428', loss_minor: 1_806, settles_card_id: trade.id, exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP', body: '' }),
      makeTradeCard(account.id, { body: 'Typed by hand.' }),
      makeCard(account.id, { kind: 'NOTE', timeframe: null, body: 'تمرکز پایین بود.' }),
    ]
    for (const card of cards) insert(journal, 'cards', cardBefore0026(card))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = rootPage()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(rootPage()).toEqual(before)
    // The fixtures hold null in all four, so equality is "every old value kept, every new column blank". Read raw,
    // and without 0028's column: this journal stops at 0026, and `getCard` names every column there is today.
    for (const card of cards) expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual(cardBefore0028(card))
    for (const column of NEW) expect(journal.prepare(`SELECT COUNT(*) AS filled FROM cards WHERE ${column} IS NOT NULL`).get()).toEqual({ filled: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('a reading, at the table', () => {
  it('goes in with a create and comes back exactly', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: TICKET, ...READ }), 'as-recorded')
    expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listAllCards(temp.db)).toEqual([card])
    expect(temp.db.prepare(`SELECT ${NEW.join(', ')} FROM cards WHERE id = ?`).get(card.id)).toEqual(READ)
  })

  it('never lets a patch move any of the four', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: TICKET, ...READ }), 'as-recorded')
    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const forged = { body: 'edited', mfe_price_scaled: 450_000, mae_price_scaled: 430_000, avg_exit_price_scaled: 449_000, excursion_timeframe: null } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, card.id, forged, INSTANT, { by: 'owner' })).toMatchObject({ body: 'edited', ...READ })
    expect(getCard(temp.db, card.id)).toMatchObject(READ)
  })
})

describe('the fill', () => {
  it('writes all four into a blank trade, once, and moves nothing else but updated_at', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: TICKET }), { by: 'owner' })
    expect(fillExcursions(temp.db, [{ id: card.id, ticket: TICKET, facts: READ }], LATER, { by: 'sync' })).toBe(1)
    expect(getCard(temp.db, card.id)).toEqual({ ...card, ...READ, updated_at: LATER })
  })

  it('never replaces a reading already there: the first one is the record', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: TICKET }), { by: 'owner' })
    fillExcursions(temp.db, [{ id: card.id, ticket: TICKET, facts: READ }], LATER, { by: 'sync' })
    const second: ExcursionFacts = { mfe_price_scaled: 450_000, mae_price_scaled: 430_000, avg_exit_price_scaled: 449_000, excursion_timeframe: 'M1' }
    expect(fillExcursions(temp.db, [{ id: card.id, ticket: TICKET, facts: second }], INSTANT, { by: 'sync' })).toBe(0)
    expect(getCard(temp.db, card.id)).toEqual({ ...card, ...READ, updated_at: LATER })
  })

  it('writes nothing onto a card that holds another ticket, a card with no ticket, or a card that is not a trade', () => {
    const account = createAccount(temp.db, makeAccount())
    const other = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:999' }), { by: 'owner' })
    const typed = createCard(temp.db, makeTradeCard(account.id), { by: 'owner' })
    const result = createCard(temp.db, makeResultCard(account.id, { mt5_ticket: TICKET }), 'as-recorded')
    const fills = [other, typed, result].map((card) => ({ id: card.id, ticket: TICKET, facts: READ }))
    expect(fillExcursions(temp.db, fills, LATER, { by: 'sync' })).toBe(0)
    for (const card of [other, typed, result]) expect(getCard(temp.db, card.id)).toEqual(card)
  })

  it('refuses a reading that is not whole or not a price, and writes none of the list', () => {
    const account = createAccount(temp.db, makeAccount())
    const good = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: TICKET }), { by: 'owner' })
    const bad = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:2' }), { by: 'owner' })
    for (const facts of [{ ...READ, mae_price_scaled: 0 }, { ...READ, excursion_timeframe: 'M5' }, { ...READ, body: 'ridden in' }, { mfe_price_scaled: 440_180 }]) {
      const fills = [{ id: good.id, ticket: TICKET, facts: READ }, { id: bad.id, ticket: 'DEAL:2', facts: facts as ExcursionFacts }]
      expect(() => fillExcursions(temp.db, fills, LATER, { by: 'sync' })).toThrow()
    }
    // One transaction: the good row before the bad one was rolled back with it.
    expect(getCard(temp.db, good.id)).toEqual(good)
  })

  /** UX-5 (D-497): the backfill that filled deleted trades is gone. Red-proof: the fill without its `visible('live')`. */
  it('does not write a trade he deleted', () => {
    const account = createAccount(temp.db, makeAccount())
    const deleted = createCard(temp.db, makeTradeCard(account.id, { mt5_ticket: 'DEAL:3' }), { by: 'owner' })
    deleteCard(temp.db, deleted.id, LATER)
    expect(fillExcursions(temp.db, [{ id: deleted.id, ticket: 'DEAL:3', facts: READ }], LATER, { by: 'sync' })).toBe(0)
    expect(getCardInAnyState(temp.db, deleted.id)).toMatchObject({ mfe_price_scaled: null, excursion_timeframe: null })
  })
})

describe('0026’s CHECKs, by name', () => {
  it.each([
    ['excursion_only_on_a_trade', { ...READ }],
  ])('%s: a card that is not a trade holds none of them', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    const row = { ...makeResultCard(account.id, { mt5_ticket: TICKET }), ...more }
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['excursion_only_on_a_trade', { ...READ, mfe_price_scaled: 0 }],
    ['excursion_only_on_a_trade', { ...READ, mfe_price_scaled: -440_180 }],
    ['excursion_has_both_extremes', { ...READ, mae_price_scaled: null }],
    ['excursion_has_both_extremes', { mae_price_scaled: 439_105 }],
    ['excursion_adverse_is_a_price', { ...READ, mae_price_scaled: 0 }],
    ['excursion_has_its_average_exit', { ...READ, avg_exit_price_scaled: null }],
    ['excursion_has_its_average_exit', { avg_exit_price_scaled: 439_836 }],
    ['excursion_average_exit_is_a_price', { ...READ, avg_exit_price_scaled: -1 }],
    ['excursion_has_its_timeframe', { ...READ, excursion_timeframe: null }],
    ['excursion_has_its_timeframe', { excursion_timeframe: 'M1' }],
    ['excursion_timeframe_is_known', { ...READ, excursion_timeframe: 'M5' }],
    ['excursion_timeframe_is_known', { ...READ, excursion_timeframe: 'm1' }],
    ['excursion_timeframe_is_known', { ...READ, excursion_timeframe: '' }],
  ])('%s refuses %j on a synced trade, and so does the schema', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    const row = tradeRow(account.id, more)
    // The two agree in both directions: what the table refuses, a backup's parse refuses too.
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy(constraint))
  })

  it('excursion_is_metatraders: a trade with no ticket was not read from a deal', () => {
    const account = createAccount(temp.db, makeAccount())
    const row = tradeRow(account.id, { mt5_ticket: null, ...READ })
    expect(CardSchema.safeParse(row).success).toBe(false)
    expect(() => { insert(temp.db, 'cards', row) }).toThrow(refusedBy('excursion_is_metatraders'))
  })

  it('takes a trade with all four blank, and one with all four set — a buy’s and a sell’s', () => {
    const account = createAccount(temp.db, makeAccount())
    const rows = [
      {},
      { ...READ },
      // A sell from 4394.12: the favourable level is below the entry and the adverse one above it. No CHECK orders them.
      { direction: 'SHORT', stop_price_scaled: 439_900, target_price_scaled: 438_500, mfe_price_scaled: 438_640, mae_price_scaled: 439_655, avg_exit_price_scaled: 438_910, excursion_timeframe: 'M1' },
    ]
    rows.forEach((more, index) => {
      const row = tradeRow(account.id, { id: makeCard(account.id).id, mt5_ticket: `DEAL:${String(900 + index)}`, ...more })
      expect(CardSchema.safeParse(row).success, JSON.stringify(more)).toBe(true)
      insert(temp.db, 'cards', row)
    })
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM cards').get()).toEqual({ rows: rows.length })
  })
})
