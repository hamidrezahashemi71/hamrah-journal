import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { accountBefore0016, CARD_COLUMNS_SINCE_0017, makeAccount, makeCard, makeCardOfKind, makeImage, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

const MIGRATION = '0014_result_settles_trade.sql'

/**
 * **Migration 0014, the `cards` rebuild, held at the table** (day 23B-1c).
 *
 * Two halves. The first runs on a journal **at 0013** with the shapes his real one has — a plan, a trade
 * recorded from it carrying its broker's costs, stamp and ticket, a result, a card he deleted, and the
 * screenshots on them — then applies 0014 alone and asserts every row came through as itself, every image
 * still points at its card, and the indexes are back. That is the claim that matters on `data/`, which no
 * session migrates: he does, with the commands this session hands over (rule 19).
 *
 * The second asserts the new rules by **name**, raw SQL throughout: the CHECK is the guarantee, and
 * `restoreNewestBackup` inserts rows directly (D-087).
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

/** The constraint that refused a write, by name — never a bare /CHECK/, which any rule satisfies. */
const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

/** A row as a journal before 0014 holds it: the new column does not exist there, nor 0015's `amount_minor` (23B-4). */
const before0014 = (row: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(row).filter(([column]) => column !== 'settles_card_id' && column !== 'amount_minor' && !CARD_COLUMNS_SINCE_0017.includes(column)))

function insertInto(db: Db, table: string, row: Record<string, unknown>): void {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((c) => `@${c}`).join(', ')})`).run(row)
}

describe('0014 on a journal at 0013', () => {
  const BEFORE_0014 = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql') && file < MIGRATION)
    .sort()

  let journal: Db
  let scratch: string

  const account = makeAccount()
  const plan = makeCard(account.id, { kind: 'PLAN', timeframe: 'M15', mt5_ticket: 'ORDER:385781746' })
  const trade = makeTradeCard(account.id, {
    from_plan_card_id: plan.id,
    mt5_ticket: 'DEAL:342038203',
    commission_minor: -37,
    swap_minor: 0,
    mt5_broker_time: '2026-10-06T13:31:19',
  })
  const result = makeResultCard(account.id, { profit_minor: 0, loss_minor: 1306 })
  const deleted = makeCard(account.id, { kind: 'NOTE', timeframe: null, deleted_at: '2026-10-07T09:00:00+03:30' })
  const cards = [plan, trade, result, deleted]
  const images = [makeImage(trade.id), makeImage(trade.id, { sort_index: 1 }), makeImage(deleted.id)]

  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(temp.dataRoot, 'before-0014-'))
    for (const file of BEFORE_0014) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0013.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE_0014)

    insertInto(journal, 'accounts', accountBefore0016(account))
    for (const card of cards) insertInto(journal, 'cards', before0014(card))
    for (const image of images) insertInto(journal, 'card_images', { ...image })

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
  })

  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })

  it('copies every card across as itself, with the new column null', () => {
    for (const card of cards) {
      expect(journal.prepare('SELECT * FROM cards WHERE id = ?').get(card.id)).toEqual({
        ...before0014(card),
        settles_card_id: null,
      })
    }
  })

  it('keeps every image row, each on the card it was on', () => {
    const rows = journal.prepare('SELECT * FROM card_images ORDER BY id').all()
    expect(rows).toEqual([...images].sort((a, b) => a.id.localeCompare(b.id)))
  })

  it('keeps the card he deleted deleted', () => {
    expect(journal.prepare('SELECT deleted_at FROM cards WHERE id = ?').get(deleted.id)).toEqual({
      deleted_at: deleted.deleted_at,
    })
  })

  it('has every index back, the ticket index still partial and unique', () => {
    const indexes = journal
      .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL ORDER BY name")
      .all() as { name: string; sql: string }[]
    expect(indexes.map((index) => index.name)).toEqual([
      'idx_cards_account_day',
      'idx_cards_from_plan',
      'idx_cards_settles',
      'idx_cards_ticket',
    ])
    // The ticket rule still refuses a second live card holding one deal — the index came back unique.
    expect(() => {
      insertInto(journal, 'cards', { ...before0014(makeTradeCard(account.id, { mt5_ticket: trade.mt5_ticket })), settles_card_id: null })
    }).toThrow(/UNIQUE constraint failed/)
  })

  it('leaves the account cascade working — screenshots rows included', () => {
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(account.id)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
    expect(journal.prepare('SELECT COUNT(*) AS n FROM card_images').get()).toEqual({ n: 0 })
  })
})

describe('what 0014 lets a #result carry, and what it refuses', () => {
  let accountId: string

  beforeEach(() => {
    const account = makeAccount()
    insertInto(temp.db, 'accounts', { ...account })
    accountId = account.id
  })

  it('takes the #trade a #result settles', () => {
    const trade = makeTradeCard(accountId)
    insertInto(temp.db, 'cards', { ...trade })
    expect(() => {
      insertInto(temp.db, 'cards', { ...makeResultCard(accountId), settles_card_id: trade.id })
    }).not.toThrow()
  })

  /** Many-to-one: a partial close is two results, one per closing deal, settling the one trade. */
  it('takes two results settling one trade', () => {
    const trade = makeTradeCard(accountId)
    insertInto(temp.db, 'cards', { ...trade })
    insertInto(temp.db, 'cards', { ...makeResultCard(accountId), settles_card_id: trade.id })
    insertInto(temp.db, 'cards', { ...makeResultCard(accountId), settles_card_id: trade.id })
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM cards WHERE settles_card_id = ?').get(trade.id)).toEqual({ n: 2 })
  })

  it.each(['ANALYSIS', 'PLAN', 'TRADE', 'NOTE'] as const)('refuses settles_card_id on a %s', (kind) => {
    const trade = makeTradeCard(accountId)
    insertInto(temp.db, 'cards', { ...trade })
    // Each row is otherwise legal for its kind (built off its own schema), so the settles rule is the only one left.
    const row = makeCardOfKind(accountId, CARD_KINDS[kind])
    expect(() => {
      insertInto(temp.db, 'cards', { ...row, settles_card_id: trade.id })
    }).toThrow(refusedBy('settles_only_on_a_result'))
  })

  it('refuses a link to a card that does not exist', () => {
    expect(() => {
      insertInto(temp.db, 'cards', { ...makeResultCard(accountId), settles_card_id: 'no-such-card' })
    }).toThrow(/FOREIGN KEY constraint failed/)
  })

  /**
   * **A permanent delete of the trade never takes its results** — they carry money, and a cascade would move
   * the balance with nothing to say so. The link goes; the result stays.
   */
  it('keeps the result, unlinked, when its trade is removed for good', () => {
    const trade = makeTradeCard(accountId)
    const result = makeResultCard(accountId, { profit_minor: 526 })
    insertInto(temp.db, 'cards', { ...trade })
    insertInto(temp.db, 'cards', { ...result, settles_card_id: trade.id })

    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(trade.id)

    expect(temp.db.prepare('SELECT profit_minor, settles_card_id FROM cards WHERE id = ?').get(result.id)).toEqual({
      profit_minor: 526,
      settles_card_id: null,
    })
  })
})
