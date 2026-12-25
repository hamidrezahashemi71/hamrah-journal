import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KIND_LIST, CARD_KINDS, movesInDay } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { FEED_PLACE_COLUMNS, FeedIndexSchema, FeedInstantSchema, utcText } from '../../shared/schemas/feed-place.ts'
import { IsoInstantSchema } from '../../shared/schemas/primitives.ts'
import { createAccount } from '../repository/accounts.ts'
import { COLUMN_NAMES } from '../repository/card-columns.ts'
import { createCard } from '../repository/cards.ts'
import { insertCardBefore0091 } from '../test-support/cards-before-0091.ts'
import { CARD_COLUMNS_OF_0096 } from '../test-support/cards-before-0096.ts'
import { makeAccount, makeCard, makeCardOfKind, makeTradeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0091 on a journal that already exists** (FEED-MOVE-1, D-1179): two nullable columns on `cards` — no row moved or
 * rewritten, no index, no trigger, no other object touched — and what the table itself holds, by raw SQL, for a restore inserts
 * rows directly.
 *
 * **The CHECKs are asked on the latest schema**, never on one stopped at 0091: a later rebuild of `cards` that forgets one goes
 * red here (data-integrity-reviewer, the plan's §12.2 MINOR 8).
 *
 * Red-proofs, each against this file alone: each of the four CHECKs taken out of the DDL; a back-fill; a kind that moves in the
 * registry and not in the table.
 */
const MIGRATION = '0091_feed_move.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-30'
const AT = '2026-11-30T09:46:00.000Z'

let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

describe('0091 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  let accountId: string
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0091-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0090.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
    accountId = createAccount(journal, makeAccount({ name: 'Alpari-25K' })).id
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })
  const apply = (): void => {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
  }
  const schema = (): { name: string; sql: string | null }[] => journal.prepare("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { name: string; sql: string | null }[]
  const everything = (): Record<string, unknown[]> => {
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    return Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all()]))
  }

  it('is the one after 0090', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0090_order_end.sql')
  })

  it('adds the two, NULL on every row — live, binned, nested, of any kind — and moves or rewrites nothing in any table', () => {
    const put = (card: Card): string => insertCardBefore0091(journal, card).id
    const note = put(makeCard(accountId, { id: testId('note'), kind: 'NOTE', timeframe: null, day: DAY }))
    put(makeCard(accountId, { id: testId('under'), kind: 'NOTE', timeframe: null, day: DAY, sort_index: 1, attached_to_card_id: note }))
    const binned = put(makeCard(accountId, { id: testId('gone'), kind: 'PLAN', timeframe: null, day: DAY, sort_index: 2 }))
    journal.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run('2026-11-30T14:00:00+03:30', binned)
    put(makeTradeCard(accountId, { id: testId('trade'), day: DAY, sort_index: 3, symbol: null, direction: null, entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, volume_lots_hundredths: null, risk_input_mode: null, risk_pct_bp: null, balance_at_plan_minor: null }))
    const [objects, before] = [schema(), everything()]
    expect(before.cards).toHaveLength(4)

    apply()

    expect(schema().map((object) => object.name)).toEqual(objects.map((object) => object.name))
    expect(schema().filter((object, index) => object.sql !== objects[index]?.sql).map((object) => object.name)).toEqual(['cards'])
    expect(everything()).toEqual({ ...before, cards: before.cards?.map((row) => ({ ...(row as object), moved_to_index: null, moved_to_at: null })) })
    expect(journal.pragma('foreign_key_check')).toEqual([])
    const columns = (journal.prepare("SELECT name FROM pragma_table_info('cards') ORDER BY cid").all() as { name: string }[]).map((column) => column.name)
    expect(columns.slice(-2), 'the order COLUMN_NAMES and FEED_PLACE_COLUMNS follow').toEqual([...FEED_PLACE_COLUMNS])
    expect(COLUMN_NAMES.filter((name) => !CARD_COLUMNS_OF_0096.includes(name)).slice(-2)).toEqual([...FEED_PLACE_COLUMNS])
  })
})

describe('what the table holds, on the latest schema', () => {
  let accountId: string
  let sequence = 0
  beforeEach(() => { accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id })
  const note = (more: Partial<Card> = {}): string => createCard(temp.db, makeCard(accountId, { id: testId('note'), kind: 'NOTE', timeframe: null, day: DAY, sort_index: ++sequence, ...more }), { by: 'owner' }).id
  const place = (id: string, at: unknown, index: unknown): void => { temp.db.prepare('UPDATE cards SET moved_to_at = ?, moved_to_index = ? WHERE id = ?').run(at, index, id) }
  const placeOf = (id: string): unknown => temp.db.prepare('SELECT moved_to_at AS at, moved_to_index AS "index", typeof(moved_to_index) AS held FROM cards WHERE id = ?').get(id)
  /** Whether the table takes a place — and, when it does not, the CHECK it names. */
  const asked = (at: unknown, index: unknown, id = note()): string => {
    try {
      place(id, at, index)
      return 'taken'
    } catch (error) {
      return (error as Error).message.replace('CHECK constraint failed: ', '')
    }
  }

  it('takes a place between two positions — above zero and below — and lets it go', () => {
    const card = note()
    for (const index of [2.5, 0.5, -0.5, -12.0625, 999_999_999.5]) {
      place(card, AT, index)
      expect(placeOf(card)).toEqual({ at: AT, index, held: 'real' })
    }
    place(card, null, null)
    expect(placeOf(card)).toEqual({ at: null, index: null, held: 'null' })
  })

  it('refuses a whole number — those are the cards’ own positions — and anything past the bound, infinities among them', () => {
    for (const index of [0, 3, -1, 3n, 1e9, 1e9 + 0.5, -1e9 - 0.5, Infinity, -Infinity, 'x']) expect(asked(AT, index), String(index)).toBe('card_moved_to_index_is_between_places')
  })

  // One spelling: what `toISOString` writes. The impossible dates and the 24th hour are ones SQLite reads and a page does not (the reviewer's MINOR 1).
  it('refuses an instant that is not one in UTC, spelled the one way', () => {
    for (const at of ['2026-11-30T13:16:00.000+03:30', '2026-11-30T13:16:00.000', '2026-11-30T13:16:00Z', '2026-11-30T13:16:00.5Z', '2026-11-30T13:16:00.1234Z', '2026-11-30T13:16Z', '2026-11-30 13:16:00.000Z', '2026-11-30', '13:16', 'now', '2026-13-40T13:16:00.000Z', '2026-11-31T13:16:00.000Z', '2026-11-30T24:00:00.000Z', '2026-11-20T24:00:00.000Z', '2026-11-01T24:30:00.000Z']) {
      expect(asked(at, 2.5), at).toBe('card_moved_to_at_is_utc')
    }
  })

  it('refuses half a place', () => {
    expect(asked(AT, null)).toBe('card_moved_to_is_whole')
    expect(asked(null, 2.5)).toBe('card_moved_to_is_whole')
  })

  it('takes one on exactly the kinds the registry lets him move', () => {
    const trade = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, { day: DAY }), { by: 'owner' })
    const made = CARD_KIND_LIST.map((definition) => ({
      kind: definition.id,
      id: createCard(temp.db, makeCardOfKind(accountId, definition, { day: DAY, sort_index: ++sequence, ...(definition.id === CARD_KINDS.LIVE.id ? { live_of_card_id: trade.id, attached_to_card_id: trade.id } : {}) }), { by: 'system' }).id,
    }))
    expect(made.map(({ kind, id }) => [kind, asked(AT, 2.5, id)])).toEqual(CARD_KIND_LIST.map(({ id }) => [id, movesInDay(id) ? 'taken' : 'card_moved_only_where_he_writes']))
  })

  it('takes one on a card drawn under another, and one in the bin keeps its own', () => {
    const parent = note()
    const child = note({ attached_to_card_id: parent })
    place(child, AT, 2.5)
    temp.db.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run('2026-11-30T14:00:00+03:30', child)
    expect(placeOf(child)).toEqual({ at: AT, index: 2.5, held: 'real' })
  })

  // A backup's row is judged by the schema before anything is written; what the schema lets through, the table must take — or a
  // hand-edited file fails on a raw constraint inside the restore (the reviewer's MINOR 7).
  it('takes every place the schema takes, and a neighbour’s time however it was written — or the schema refuses it first', () => {
    const spellings = ['2026-11-30T13:16:00+03:30', '2026-11-30T09:46:00Z', '2026-11-30T09:46:00.5Z', '2026-11-30T09:46:00.123456789Z', '2026-11-30T23:59:59.999-12:00', '2026-11-30T09:46:00+23:59', '2026-11-30T09:46:00-23:59', '2024-02-29T00:00:00Z', '0001-01-01T00:00:00Z', '9999-12-31T23:59:59Z', '9999-12-31T23:59:59-12:00', '0000-01-01T00:00:00+03:30', '2026-11-30T24:00:00Z', '2026-11-30T09:46Z', '2026-11-30']
    const read = spellings.filter((text) => IsoInstantSchema.safeParse(text).success)
    expect(read.length).toBeGreaterThan(8)
    for (const text of read) {
      const utc = utcText(Date.parse(text))
      expect(Date.parse(utc), text).toBe(Date.parse(text))
      expect(asked(utc, 2.5) === 'taken', `${text}: the table and the schema answer alike`).toBe(FeedInstantSchema.safeParse(utc).success)
    }
    expect(read.filter((text) => !FeedInstantSchema.safeParse(utcText(Date.parse(text))).success), 'a year of five digits, or before 0000').toEqual(['9999-12-31T23:59:59-12:00', '0000-01-01T00:00:00+03:30'])
    const raw = [...spellings, AT, '2026-11-20T24:00:00.000Z', '2026-11-31T09:46:00.000Z', '2026-11-30T25:00:00.000Z', 'x', '']
    for (const text of raw) expect(asked(text, 2.5) === 'taken', `“${text}”: alike, both ways`).toBe(FeedInstantSchema.safeParse(text).success)
    for (const index of [2.5, -0.5, 0.1 + 0.2, 1e9 - 0.5, 1e9 + 0.5, 5e-324, 3, 0, -0, 1e9, Infinity, NaN]) if (FeedIndexSchema.safeParse(index).success) expect(asked(AT, index), String(index)).toBe('taken')
  })
})
