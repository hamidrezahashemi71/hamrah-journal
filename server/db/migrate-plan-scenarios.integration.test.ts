import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { definitionsOfAnOlderBackup } from '../../shared/definitions-before-0027.ts'
import { CardSchema, type Card } from '../../shared/schemas/card.ts'
import { AI_SOURCES_BEFORE_0029 } from '../../shared/settings-before-0029.ts'
import { createAccount } from '../repository/accounts.ts'
import { cardOfRow, rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0030, cardBefore0036 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard, makeImage, makeResultCard, makeTradeCard, POSITION } from '../test-support/fixtures.ts'
import { before0094 } from '../test-support/instrument-row.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0030 against a journal that already holds cards** (PLAN-1): `cards` is rebuilt so that a `#plan` may name
 * its setup, and gains a plan's either/or group, its label and the analysis it was drawn from.
 *
 * What must hold is 0027's and 0029's bar for a rebuild, and nothing more is asked of this one: **every card's every
 * column exactly as it was**, every CHECK, foreign key and index it had, the three new columns NULL on every row.
 *
 * Red-proofs, each a mutation of the migration file itself run against this file alone and then put back, each red:
 * `setup_id` copied as NULL; `mistake_tags` copied as NULL; `closed_volume_lots_hundredths` copied as NULL;
 * `author_source_id` copied as NULL; `idx_cards_ticket` not recreated; `idx_cards_setup` not recreated; one CHECK
 * deleted from `cards_new` (`excursion_is_metatraders`); `setup_is_one_of_the_setups` left out;
 * `setup_on_a_trade_or_a_plan` left as `kind = 'TRADE'`; `scenario_group_only_on_a_plan` and
 * `scenario_label_only_on_a_plan` each made `CHECK (1)`; `analysis_is_another_card` made `CHECK (1)`; the newline
 * clause left out of `scenario_label_is_a_line`; its two space clauses left out; `analysis_card_id` declared without
 * `ON DELETE SET NULL` — fifteen.
 */
/** Every card through the row schema, read from a journal at 0030 — ★ (0036, a later column) at its default. */
const readBack = (db: Db): Card[] => db.prepare('SELECT * FROM cards').all().map((row) => cardOfRow({ ...(row as object), starred: 0 }))

const MIGRATION = '0030_plan_scenarios.sql'
const ALL = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
const BEFORE = ALL.filter((file) => file < MIGRATION)
const [CLAUDE] = AI_SOURCES_BEFORE_0029.map((source) => source.id) as [string]

const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const define = (db: Db, accountId: string): void => {
  for (const row of definitionsOfAnOlderBackup([{ account_id: accountId, symbol: 'XAUUSD' }], '2026-10-10T09:00:00+03:30')) insert(db, 'instruments', before0094(row))
}
const rows = (db: Db, sql: string): Record<string, unknown>[] => db.prepare(sql).all() as Record<string, unknown>[]
const ddlOf = (db: Db, table: string): string => (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table) as { sql: string }).sql
const checksOf = (ddl: string): string[] => [...ddl.matchAll(/CONSTRAINT\s+(\w+)\s+CHECK/g)].map((match) => match[1] ?? '').sort()
const unnamedChecks = (ddl: string): number => (ddl.match(/\bCHECK\b/g)?.length ?? 0) - checksOf(ddl).length
const indexesOf = (db: Db): { name: string; sql: string }[] =>
  db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'cards' AND sql IS NOT NULL ORDER BY name").all() as { name: string; sql: string }[]

// ## The journal at 0029
//
// One account holding a card of every kind he writes, each carrying everything the earlier migrations gave its kind —
// so the copy has every column to drop, and a column dropped is a string that differs.

const ACCOUNT = makeAccount({ name: 'FeneFX' })
const analysis = makeCard(ACCOUNT.id, { body: 'Gold under the Asia high.', author: 'AI', author_source_id: CLAUDE })
const pasted = makeCard(ACCOUNT.id, { kind: 'NOTE', timeframe: null, body: 'Pasted.', copied_from_account: 'Alpari demo 2', copied_from_day: '2026-10-09' })
const plan = makeCard(ACCOUNT.id, { kind: 'PLAN', body: 'Sell the high.', ...POSITION, direction: 'SHORT', stop_price_scaled: 440_100, plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:375371967' })
const words = makeCard(ACCOUNT.id, { kind: 'PLAN', timeframe: null, body: 'Waiting for London.' })
const trade = makeTradeCard(ACCOUNT.id, {
  from_plan_card_id: plan.id, setup_id: 'SP2L@1.0', checklist_answers: { 1: 'YES', 3: 'NO' }, plan_adherence: 'PARTLY', mistake_tags: ['CHASED'],
  mt5_ticket: 'DEAL:70', mt5_position_ticket: 'POSITION:70', commission_minor: -14, swap_minor: 0, mt5_broker_time: '2026-10-10T11:40:00',
  stop_source: 'ORDER', stop_set_broker_time: '2026-10-10T11:40:00', startup_stop_scaled: 438_941, close_stop_scaled: 439_412,
  pyramid_id: 'DEAL:70', leg_index: 1, mfe_price_scaled: 440_500, mae_price_scaled: 439_000, avg_exit_price_scaled: 440_200, excursion_timeframe: 'M1',
})
const result = makeResultCard(ACCOUNT.id, {
  settles_card_id: trade.id, mt5_ticket: 'DEAL:71', profit_minor: 512, loss_minor: 0, commission_minor: -7, swap_minor: 0, mt5_broker_time: '2026-10-10T11:42:25',
  exit_price_scaled: 440_200, exit_price_scale: 100, exit_reason: 'TARGET', closed_volume_lots_hundredths: 1,
})
const deleted = makeTradeCard(ACCOUNT.id, { setup_id: 'NONE', deleted_at: '2026-10-11T09:00:00+03:30' })
const CARDS: readonly Card[] = [analysis, pasted, plan, words, trade, result, deleted]
const IMAGES = [makeImage(plan.id), makeImage(analysis.id)]

let temp: TempDb
let scratch: string
let journal: Db
let before: { cards: string; images: string; closures: string; columns: string[]; ddl: string; indexes: { name: string; sql: string }[] }

beforeEach(() => {
  temp = makeTempDb('none')
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0030-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0029.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  createAccount(journal, ACCOUNT)
  define(journal, ACCOUNT.id)
  for (const card of CARDS) insert(journal, 'cards', cardBefore0030(rowOfCard(CardSchema.parse(card))))
  for (const image of IMAGES) insert(journal, 'card_images', image)
  insert(journal, 'plan_closures', { id: '7f1c2f4e-6b7a-4d3e-8a91-2c5d7e9f0a1b', card_id: words.id, source: 'WITHDRAWN', order_ticket: null, order_state: null, broker_time: null, closed_at: '2026-10-10T12:00:00+03:30', created_at: '2026-10-10T12:00:00+03:30' })
  before = {
    cards: JSON.stringify(rows(journal, 'SELECT * FROM cards ORDER BY id')), images: JSON.stringify(rows(journal, 'SELECT * FROM card_images ORDER BY id')),
    closures: JSON.stringify(rows(journal, 'SELECT * FROM plan_closures ORDER BY id')),
    columns: (journal.pragma('table_info(cards)') as { name: string }[]).map((column) => column.name), ddl: ddlOf(journal, 'cards'), indexes: indexesOf(journal),
  }
})
afterEach(() => {
  journal.close()
  fs.rmSync(scratch, { recursive: true, force: true })
  temp.cleanup()
})

const NEW_COLUMNS = ['scenario_group_id', 'scenario_label', 'analysis_card_id']
const withoutNew = (row: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(row).filter(([name]) => !NEW_COLUMNS.includes(name)))

function apply0030(): void {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

describe('0030 on a journal that already exists', () => {
  // It was the last until 0031 (DAY-REVIEW-1); `migrate-day-reviews` now holds which is last.
  it('is the one after 0029, and the one before 0031', () => {
    expect(BEFORE.at(-1)).toBe('0029_setups_and_ai_sources.sql')
    expect(ALL[ALL.indexOf(MIGRATION) + 1]).toBe('0031_day_reviews.sql')
  })

  /** The whole point. One string before, the same string after — and it is not a string of nothing. */
  it('leaves every card’s every column as it was, byte for byte, and gives each the three new columns as NULL', () => {
    apply0030()
    const after = rows(journal, 'SELECT * FROM cards ORDER BY id')

    expect(JSON.stringify(after.map(withoutNew))).toBe(before.cards)
    expect(JSON.stringify(rows(journal, 'SELECT * FROM card_images ORDER BY id'))).toBe(before.images)
    expect(JSON.stringify(rows(journal, 'SELECT * FROM plan_closures ORDER BY id'))).toBe(before.closures)

    // Not vacuous: every card is in both, and the ones that carry the most carry it still, as text the table holds.
    expect(after).toHaveLength(CARDS.length)
    expect(after.find((row) => row.id === trade.id)).toMatchObject({
      from_plan_card_id: plan.id, setup_id: 'SP2L@1.0', checklist_answers: '{"1":"YES","3":"NO"}', mistake_tags: '["CHASED"]', mt5_position_ticket: 'POSITION:70',
      commission_minor: -14, stop_source: 'ORDER', pyramid_id: 'DEAL:70', leg_index: 1, mfe_price_scaled: 440_500, excursion_timeframe: 'M1',
    })
    expect(after.find((row) => row.id === result.id)).toMatchObject({ settles_card_id: trade.id, exit_price_scaled: 440_200, exit_price_scale: 100, exit_reason: 'TARGET', closed_volume_lots_hundredths: 1 })
    expect(after.find((row) => row.id === plan.id)).toMatchObject({ plan_source: 'PENDING_ORDER', mt5_ticket: 'ORDER:375371967', balance_at_plan_minor: 1_000_000 })
    expect(after.find((row) => row.id === analysis.id)).toMatchObject({ author: 'AI', author_source_id: CLAUDE })
    expect(after.find((row) => row.id === pasted.id)).toMatchObject({ copied_from_account: 'Alpari demo 2', copied_from_day: '2026-10-09' })
    expect(after.find((row) => row.id === deleted.id)).toMatchObject({ deleted_at: '2026-10-11T09:00:00+03:30', setup_id: 'NONE' })
    for (const row of after) for (const column of NEW_COLUMNS) expect(row[column], `${String(row.id)}.${column}`).toBeNull()

    // The 55 it had, in the order it had them, and the three after them.
    const names = (journal.pragma('table_info(cards)') as { name: string }[]).map((column) => column.name)
    expect(before.columns).toHaveLength(55)
    expect(names).toEqual([...before.columns, ...NEW_COLUMNS])
    // And every one reads back through the row schema as the card it was.
    expect(readBack(journal).map((card) => card.id).sort()).toEqual(CARDS.map((card) => card.id).sort())
  })

  it('rebuilds `cards` with every CHECK, reference and index it had — the setup’s one renamed, the scenario’s six and two indexes added', () => {
    apply0030()
    const ddl = ddlOf(journal, 'cards')
    const expected = [
      ...checksOf(before.ddl).filter((name) => name !== 'setup_only_on_a_trade'), 'setup_on_a_trade_or_a_plan',
      'scenario_group_only_on_a_plan', 'scenario_group_is_an_id', 'scenario_label_only_on_a_plan', 'scenario_label_is_a_line', 'analysis_only_on_a_plan', 'analysis_is_another_card',
    ].sort()
    expect(checksOf(ddl)).toEqual(expected)
    expect(checksOf(before.ddl)).toContain('setup_only_on_a_trade')
    expect(unnamedChecks(ddl)).toBe(unnamedChecks(before.ddl))
    expect(checksOf(ddl).length).toBeGreaterThan(55)

    expect(indexesOf(journal)).toEqual([
      ...before.indexes,
      { name: 'idx_cards_analysis', sql: 'CREATE INDEX idx_cards_analysis ON cards(analysis_card_id) WHERE analysis_card_id IS NOT NULL' },
      { name: 'idx_cards_scenario_group', sql: 'CREATE INDEX idx_cards_scenario_group ON cards(scenario_group_id) WHERE scenario_group_id IS NOT NULL' },
    ].sort((a, b) => (a.name < b.name ? -1 : 1)))
    expect(before.indexes).toHaveLength(7)

    const references = (journal.pragma('foreign_key_list(cards)') as { table: string; from: string; to: string; on_delete: string }[]).map((key) => `${key.from} → ${key.table}.${key.to} (${key.on_delete})`).sort()
    expect(references).toEqual([
      'account_id → accounts.id (CASCADE)',
      'account_id → instruments.account_id (NO ACTION)',
      'analysis_card_id → cards.id (SET NULL)',
      'author_source_id → ai_sources.id (NO ACTION)',
      'from_plan_card_id → cards.id (SET NULL)',
      'settles_card_id → cards.id (SET NULL)',
      'setup_id → setups.id (NO ACTION)',
      'symbol → instruments.symbol (NO ACTION)',
    ])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all()).toEqual([])
  })

  it('keeps the tables that hang off a card hanging off it: an image and a closure still go with their card', () => {
    apply0030()
    journal.prepare('DELETE FROM cards WHERE id IN (?, ?)').run(analysis.id, words.id)
    expect(rows(journal, 'SELECT card_id FROM card_images').map((row) => row.card_id)).toEqual([plan.id])
    expect(rows(journal, 'SELECT card_id FROM plan_closures')).toEqual([])
  })

  /** The runner's promise, for this file: a row it cannot carry rolls the WHOLE file back and leaves 0029 standing. */
  it('rolls back whole, leaving the journal at 0029, when a card names a setup the list does not hold', () => {
    journal.pragma('foreign_keys = OFF')
    journal.prepare("UPDATE cards SET setup_id = 'SP2L@9.9' WHERE id = ?").run(deleted.id)
    journal.pragma('foreign_keys = ON')
    const cards = JSON.stringify(rows(journal, 'SELECT * FROM cards ORDER BY id'))

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(() => migrateDeliberately(journal, scratch)).toThrow(/0030_plan_scenarios\.sql would leave 1 foreign key violation\(s\) in cards — rolled back/)

    expect(JSON.stringify(rows(journal, 'SELECT * FROM cards ORDER BY id'))).toBe(cards)
    expect((journal.pragma('table_info(cards)') as { name: string }[]).map((column) => column.name)).not.toContain('scenario_group_id')
    expect(journal.prepare('SELECT COUNT(*) AS n FROM schema_migrations WHERE version = ?').get(MIGRATION)).toEqual({ n: 0 })
    expect(journal.pragma('foreign_keys', { simple: true })).toBe(1)
  })
})

/** **Every rule 0030 names, by its name, in raw SQL** — and the row schema agreeing about each (D-087). */
describe('what 0030 lets a card hold', () => {
  const GROUP = '5c3e0000-0000-4000-8000-000000000001'
  const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
  // As a journal at 0030 holds it: today's row less the columns of later migrations (0036's ★).
  const put = (card: Card): void => { insert(journal, 'cards', cardBefore0036(rowOfCard(card))) }
  const isRow = (card: Card): boolean => CardSchema.safeParse(card).success

  beforeEach(() => { apply0030() })

  it('lets a plan name a setup, a group, a label and the analysis it was drawn from — and reads it back', () => {
    const grouped = makeCard(ACCOUNT.id, { kind: 'PLAN', body: 'Buy the pullback.', ...POSITION, setup_id: 'SP2L@1.0', scenario_group_id: GROUP, scenario_label: 'Buy pullback', analysis_card_id: analysis.id })
    expect(isRow(grouped)).toBe(true)
    put(grouped)
    expect(readBack(journal).find((card) => card.id === grouped.id)).toEqual({ ...grouped, ref: null }) // a journal at 0036 has no ref column (0067)
  })

  it.each([
    ['scenario_group_only_on_a_plan', { scenario_group_id: GROUP }],
    ['scenario_label_only_on_a_plan', { scenario_label: 'Sell high' }],
    ['analysis_only_on_a_plan', { analysis_card_id: analysis.id }],
  ] as const)('refuses, by %s, the column on a card that is not a plan — as the row schema does', (constraint, columns) => {
    for (const card of [makeTradeCard(ACCOUNT.id, columns), makeCard(ACCOUNT.id, { kind: 'NOTE', timeframe: null, ...columns })]) {
      expect(isRow(card), card.kind).toBe(false)
      expect(() => { put(card) }, card.kind).toThrow(refusedBy(constraint))
    }
  })

  it('still keeps a setup off every kind that is neither a trade nor a plan', () => {
    const note = makeCard(ACCOUNT.id, { kind: 'NOTE', timeframe: null, setup_id: 'NONE' })
    expect(isRow(note)).toBe(false)
    expect(() => { put(note) }).toThrow(refusedBy('setup_on_a_trade_or_a_plan'))
    // …and the answers about an execution off a plan.
    expect(() => { put(makeCard(ACCOUNT.id, { kind: 'PLAN', setup_id: 'SP2L@1.0', plan_adherence: 'YES' })) }).toThrow(refusedBy('adherence_only_on_a_trade'))
  })

  it.each([
    ['scenario_group_is_an_id', { scenario_group_id: 'group-1' }],
    ['scenario_label_is_a_line', { scenario_label: '' }],
    ['scenario_label_is_a_line', { scenario_label: 'x'.repeat(61) }],
    ['scenario_label_is_a_line', { scenario_label: 'Sell\nhigh' }],
    ['scenario_label_is_a_line', { scenario_label: 'Sell\rhigh' }],
    ['scenario_label_is_a_line', { scenario_label: ' Sell high' }],
    ['scenario_label_is_a_line', { scenario_label: 'Sell high ' }],
    ['scenario_label_is_a_line', { scenario_label: '   ' }],
  ] as const)('refuses, by %s, a value that is not one — as the row schema does', (constraint, columns) => {
    const card = makeCard(ACCOUNT.id, { kind: 'PLAN', ...columns })
    expect(isRow(card)).toBe(false)
    expect(() => { put(card) }).toThrow(refusedBy(constraint))
  })

  it('refuses a plan drawn from itself, and a plan drawn from a card that does not exist', () => {
    const own = makeCard(ACCOUNT.id, { kind: 'PLAN' })
    expect(() => { put({ ...own, analysis_card_id: own.id }) }).toThrow(refusedBy('analysis_is_another_card'))
    expect(() => { put(makeCard(ACCOUNT.id, { kind: 'PLAN', analysis_card_id: '5c3e0000-0000-4000-8000-00000000dead' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('clears a plan’s analysis when that card is destroyed, and keeps the plan', () => {
    const drawn = makeCard(ACCOUNT.id, { kind: 'PLAN', body: 'Sell the high.', analysis_card_id: analysis.id })
    put(drawn)
    journal.prepare('DELETE FROM cards WHERE id = ?').run(analysis.id)
    expect(rows(journal, 'SELECT id, analysis_card_id FROM cards WHERE id = ?'.replace('?', `'${drawn.id}'`))).toEqual([{ id: drawn.id, analysis_card_id: null }])
  })
})
