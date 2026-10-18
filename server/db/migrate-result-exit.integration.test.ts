import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CardSchema } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, getCard, listAllCards, updateCard } from '../repository/cards.ts'
import { cardBefore0024, cardBefore0025, INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0024 against a journal that already holds results** (EXIT-PRICE part 1, D-458 …), and its guarantees
 * held at the table: raw SQL for every CHECK, each by name, because a restore inserts rows directly (D-087).
 *
 * 0024 is three `ALTER TABLE cards ADD COLUMN`. What must hold: every value a card already had is still there, all
 * three are NULL on every card that existed — not read, never zero and never "other" — the table is not rebuilt, and
 * what the closing deal said then goes in and comes back exactly.
 *
 * Red-proofs, in one run against this file alone: `exit_price_has_its_scale` left out; `exit_price_is_metatraders`
 * left out; `exit_reason_is_known` widened by `'SL'`; the three taken out of `NEVER_UPDATED` (the forged patch moved
 * the price) — five cases went red, each under its own name, and the other fourteen stayed green.
 */
const MIGRATION = '0024_result_exit.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NEW = ['exit_price_scaled', 'exit_price_scale', 'exit_reason'] as const

/** Exit deal 342133428 on 10-06, as Addendum A measured it: closed at 4160.98, reason 4 — his stop. */
const HIS = { mt5_ticket: 'DEAL:342133428', exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' } as const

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

describe('0024 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0024-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0023.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('is the one after 0023', () => {
    expect(BEFORE.at(-1)).toBe('0023_trade_review.sql')
  })

  /** His journal at 0023: a trade, the synced result that settles it, a result he typed. */
  it('keeps every card exactly, leaves all three blank on each, and rebuilds nothing', () => {
    const account = createAccount(journal, makeAccount({ name: 'Alpari demo', mt5_account_number: 96_938 }))
    const trade = makeTradeCard(account.id, { mt5_ticket: 'DEAL:342131872', body: '' })
    const cards = [
      trade,
      makeResultCard(account.id, {
        mt5_ticket: HIS.mt5_ticket, loss_minor: 1_806, commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-06T13:47:20',
        settles_card_id: trade.id, body: '',
      }),
      makeResultCard(account.id, { profit_minor: 4_200, body: 'Closed by hand.' }),
    ]
    for (const card of cards) insert(journal, 'cards', cardBefore0024(card))
    const rootPage = (): unknown => journal.prepare("SELECT rootpage FROM sqlite_master WHERE type = 'table' AND name = 'cards'").get()
    const before = rootPage()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(rootPage()).toEqual(before)
    // The fixtures hold null in all three, so equality is "every old value kept, every new column blank". Read raw,
    // and without 0025's columns: this journal stops at 0024, and `getCard` names every column there is today.
    for (const card of cards) expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual(cardBefore0025(card))
    for (const column of NEW) expect(journal.prepare(`SELECT COUNT(*) AS filled FROM cards WHERE ${column} IS NOT NULL`).get()).toEqual({ filled: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
  })
})

describe('what the closing deal said, at the table', () => {
  it('goes in with a create and comes back exactly', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeResultCard(account.id, { ...HIS, loss_minor: 1_806 }), { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
    expect(listAllCards(temp.db)).toEqual([card])
    expect(temp.db.prepare(`SELECT ${NEW.join(', ')} FROM cards WHERE id = ?`).get(card.id)).toEqual({
      exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP',
    })
  })

  it('never lets a patch move any of the three', () => {
    const account = createAccount(temp.db, makeAccount())
    const card = createCard(temp.db, makeResultCard(account.id, { ...HIS, loss_minor: 1_806 }), { by: 'owner' })
    // Built by hand, past the request schema: the repository's own list is what holds (D-087).
    const forged = { body: 'edited', exit_price_scaled: 416_073, exit_price_scale: 1000, exit_reason: 'OTHER' } as Parameters<typeof updateCard>[2]
    expect(updateCard(temp.db, card.id, forged, INSTANT, { by: 'owner' })).toMatchObject({ body: 'edited', exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
    expect(getCard(temp.db, card.id)).toMatchObject({ exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' })
  })
})

describe('0024’s CHECKs, by name', () => {
  const resultRow = (accountId: string, more: Record<string, unknown>) => ({ ...makeResultCard(accountId, { mt5_ticket: HIS.mt5_ticket }), ...more })
  const tradeRow = (accountId: string, more: Record<string, unknown>) => {
    const row = makeTradeCard(accountId, { mt5_ticket: 'DEAL:342131872' })
    return { ...row, checklist_answers: null, mistake_tags: null, ...more }
  }

  it.each([
    ['exit_price_only_on_a_result', { exit_price_scaled: 416_098, exit_price_scale: 100 }],
    ['exit_reason_only_on_a_result', { exit_reason: 'STOP' }],
  ])('%s: a card that is not a result holds none of them', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => { insert(temp.db, 'cards', tradeRow(account.id, more)) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['exit_price_only_on_a_result', { exit_price_scaled: 0, exit_price_scale: 100 }],
    ['exit_price_only_on_a_result', { exit_price_scaled: -416_098, exit_price_scale: 100 }],
    ['exit_price_has_its_scale', { exit_price_scaled: 416_098, exit_price_scale: null }],
    ['exit_price_has_its_scale', { exit_price_scaled: null, exit_price_scale: 100 }],
    ['exit_price_scale_is_a_power_of_ten', { exit_price_scaled: 416_098, exit_price_scale: 0 }],
    ['exit_price_scale_is_a_power_of_ten', { exit_price_scaled: 416_098, exit_price_scale: 256 }],
    ['exit_price_scale_is_a_power_of_ten', { exit_price_scaled: 416_098, exit_price_scale: -100 }],
    ['exit_reason_is_known', { exit_reason: 'SL' }],
    ['exit_reason_is_known', { exit_reason: 'stop' }],
    ['exit_reason_is_known', { exit_reason: '' }],
  ])('%s refuses %j on a synced result', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => { insert(temp.db, 'cards', resultRow(account.id, more)) }).toThrow(refusedBy(constraint))
  })

  it.each([
    ['exit_price_is_metatraders', { exit_price_scaled: 416_098, exit_price_scale: 100 }],
    ['exit_reason_is_metatraders', { exit_reason: 'OTHER' }],
  ])('%s: a result with no ticket was not read from a deal', (constraint, more) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => { insert(temp.db, 'cards', resultRow(account.id, { mt5_ticket: null, ...more })) }).toThrow(refusedBy(constraint))
  })

  /**
   * **The schema and the table agree on which scales exist, in both directions** (`data-integrity-reviewer`, N1). A row
   * the schema took and the table refused would fail a sync mid-write; one the table took and the schema refused would
   * make every backup throw. Red first, against this file alone: without the schema's bound, 10⁹ parsed.
   */
  it('accepts exactly the nine powers of ten the DDL lists, in the schema and at the table alike', () => {
    const account = createAccount(temp.db, makeAccount())
    const scales = [1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000]
    scales.forEach((exit_price_scale, index) => {
      const card = makeResultCard(account.id, { mt5_ticket: `DEAL:${String(700 + index)}`, exit_price_scaled: 416_098, exit_price_scale })
      expect(CardSchema.safeParse(card).success, String(exit_price_scale)).toBe(true)
      expect(() => { insert(temp.db, 'cards', card) }).not.toThrow()
    })
    for (const exit_price_scale of [1_000_000_000, 100_000_000_000, 256, 0]) {
      const card = makeResultCard(account.id, { mt5_ticket: 'DEAL:799', exit_price_scaled: 416_098, exit_price_scale })
      expect(CardSchema.safeParse(card).success, String(exit_price_scale)).toBe(false)
      expect(() => { insert(temp.db, 'cards', card) }).toThrow(refusedBy('exit_price_scale_is_a_power_of_ten'))
    }
  })

  it('takes a result with all three blank, each scale a deal can carry, each reason, and a reason with no price', () => {
    const account = createAccount(temp.db, makeAccount())
    const rows = [
      {},
      { exit_price_scaled: 416_098, exit_price_scale: 100, exit_reason: 'STOP' },
      { exit_price_scaled: 116_752, exit_price_scale: 100_000, exit_reason: 'TARGET' },
      { exit_price_scaled: 467_215, exit_price_scale: 10, exit_reason: 'OTHER' },
      { exit_price_scaled: 46_721, exit_price_scale: 1 },
      { exit_reason: 'OTHER' },
    ]
    rows.forEach((more, index) => {
      insert(temp.db, 'cards', resultRow(account.id, { id: makeCard(account.id).id, mt5_ticket: `DEAL:${String(900 + index)}`, ...more }))
    })
    expect(temp.db.prepare('SELECT COUNT(*) AS rows FROM cards').get()).toEqual({ rows: rows.length })
  })
})
