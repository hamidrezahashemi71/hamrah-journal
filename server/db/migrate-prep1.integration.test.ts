import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// A run as 0061 wrote it — with `confirmed_at`, which 0062 moved to the day's routine row: a pre-0062 backup's shape.
import { PrepRunBackupSchema as PrepRunRowSchema } from '../../shared/schemas/backup-prep1.ts'
import { PrepLevelRowSchema } from '../../shared/schemas/prep.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { insertCardBefore0065 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0061 on a journal that already exists** (PREP-1, D-938), and the two tables' guarantees held at the table:
 * raw SQL for every named CHECK — a restore inserts rows directly, and the constraint is the guarantee — with the schema
 * refusing each of the same rows; the first-file-wins key; and what a row goes with: the card's bin keeps the link, its
 * permanent delete clears it and keeps the run, the account's delete takes both.
 *
 * Red-proof, against this file alone: `prep_level_touches_on_tradable_kinds` taken out of 0061 — "refuses a row
 * breaking prep_level_touches_on_tradable_kinds" failed twice.
 */
const MIGRATION = '0061_prep1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const RUN_ID = '11111111-1111-4111-8111-111111111111'

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let cardId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const runRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: RUN_ID, account_id: accountId, broker_day: '2026-11-09', symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 4257, move_atr_hundredths: 801,
  atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: '2026-11-09T09:30:00', imported_at: INSTANT, source: 'indicator',
  card_id: cardId, confirmed_at: null, ...over,
})
const levelRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({ run_id: RUN_ID, kind: 'PDH', price_scaled: 410_705, touches_48h: 2, ...over })
const insertInto = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const count = (table: string): unknown => journal.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0061-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0060.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  cardId = insertCardBefore0065(journal, makeCard(accountId, { body: 'پرپ خودکار 09:30 — XAUUSD · 2026-11-09' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

describe('0061 on a journal that already exists', () => {
  it('is the one after 0060', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0060_smb7b.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0060_smb7b.sql')
  })

  it('keeps every account, card and table as it was, adds two tables that start empty, and no trigger', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index', 'trigger') AND name NOT LIKE '%prep_%' ORDER BY name").all()
    const before = [listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]
    apply()
    expect([listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]).toEqual(before)
    expect([count('prep_runs'), count('prep_levels')]).toEqual([{ n: 0 }, { n: 0 }])
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND tbl_name LIKE 'prep_%'").all()).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('prep_runs — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed run, with or without its card and his press', () => {
    insertInto('prep_runs', runRow())
    expect(journal.prepare('SELECT * FROM prep_runs').get()).toEqual(runRow())
    expect(PrepRunRowSchema.safeParse(runRow()).success).toBe(true)
    expect(PrepRunRowSchema.safeParse(runRow({ card_id: null, confirmed_at: INSTANT })).success).toBe(true)
  })

  it.each([
    ['prep_run_id_is_an_id', { id: 'short' }],
    ['prep_run_day_is_a_day', { broker_day: '2026-11-9' }],
    ['prep_run_symbol_is_a_symbol', { symbol: '' }],
    ['prep_run_label_is_known', { label: 'UNKNOWN' }],
    ['prep_run_ratio_is_a_ratio', { ratio_bp: 10_001 }],
    ['prep_run_ratio_is_a_ratio', { ratio_bp: 0.5 }],
    ['prep_run_move_is_a_multiple', { move_atr_hundredths: -1 }],
    ['prep_run_atr5_is_a_price', { atr5_scaled: 0 }],
    ['prep_run_atr1_is_a_price', { atr1_scaled: -162 }],
    ['prep_run_bars_are_enough', { m5_bars: 59 }],
    ['prep_run_computed_at_is_broker_time', { computed_at_broker: '2026-11-09T09:30:00+02:00' }],
    ['prep_run_imported_at_is_an_instant', { imported_at: '2026-11-09T09:30:00' }],
    ['prep_run_source_is_known', { source: 'journal' }],
    ['prep_run_card_is_an_id', { card_id: 'short' }],
    ['prep_run_confirmed_at_is_an_instant', { confirmed_at: '2026-11-09 10:00' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insertInto('prep_runs', runRow(over)) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
    expect(PrepRunRowSchema.safeParse(runRow(over)).success).toBe(false)
  })

  it('holds one run per account, broker day and symbol — the first file wins', () => {
    insertInto('prep_runs', runRow())
    expect(() => { insertInto('prep_runs', runRow({ id: '22222222-2222-4222-8222-222222222222', card_id: null })) }).toThrow(/UNIQUE constraint failed: prep_runs.account_id, prep_runs.broker_day, prep_runs.symbol/)
    insertInto('prep_runs', runRow({ id: '33333333-3333-4333-8333-333333333333', symbol: 'US30', card_id: null }))
    expect(count('prep_runs')).toEqual({ n: 2 })
  })

  it('refuses an account or a card the journal does not hold', () => {
    expect(() => { insertInto('prep_runs', runRow({ account_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insertInto('prep_runs', runRow({ card_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })
})

describe('prep_levels — every rule held by the table, and refused by the schema too', () => {
  beforeEach(() => {
    apply()
    insertInto('prep_runs', runRow())
  })

  it('takes a tradable level with its touches, and a round number or a measured move without', () => {
    insertInto('prep_levels', levelRow())
    insertInto('prep_levels', levelRow({ kind: 'RN-ABOVE', price_scaled: 410_000, touches_48h: null }))
    insertInto('prep_levels', levelRow({ kind: 'MM', price_scaled: 413_460, touches_48h: null }))
    expect(count('prep_levels')).toEqual({ n: 3 })
    expect(PrepLevelRowSchema.safeParse(levelRow({ kind: 'RN-BELOW', touches_48h: null })).success).toBe(true)
  })

  it.each([
    ['prep_level_run_is_an_id', { run_id: 'short' }],
    ['prep_level_kind_is_known', { kind: 'RN' }],
    ['prep_level_price_is_a_price', { price_scaled: 0 }],
    ['prep_level_touches_are_a_count', { touches_48h: -1 }],
    ['prep_level_touches_on_tradable_kinds', { touches_48h: null }],
    ['prep_level_touches_on_tradable_kinds', { kind: 'MM', touches_48h: 0 }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insertInto('prep_levels', levelRow(over)) }).toThrow(new RegExp(`CHECK constraint failed: ${constraint}`))
    expect(PrepLevelRowSchema.safeParse(levelRow(over)).success).toBe(false)
  })

  it('holds one level of each kind per run, and none for a run the journal does not hold', () => {
    insertInto('prep_levels', levelRow())
    expect(() => { insertInto('prep_levels', levelRow({ price_scaled: 410_800 })) }).toThrow(/UNIQUE constraint failed: prep_levels.run_id, prep_levels.kind/)
    expect(() => { insertInto('prep_levels', levelRow({ run_id: '00000000-0000-4000-8000-000000000000' })) }).toThrow(/FOREIGN KEY constraint failed/)
  })
})

describe('what a row goes with', () => {
  beforeEach(() => {
    apply()
    insertInto('prep_runs', runRow())
    insertInto('prep_levels', levelRow())
  })

  it('the card’s bin keeps the link, and its restore is still the prep card', () => {
    migrateDeliberately(journal) // the bin is the latest journal's: it reads every cards column since (0065's show_on_chart)
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(journal.prepare('SELECT card_id FROM prep_runs').get()).toEqual({ card_id: cardId })
    expect(restoreCard(journal, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT card_id FROM prep_runs').get()).toEqual({ card_id: cardId })
  })

  it('the card’s permanent delete clears the link and keeps the run and its levels — the facts stand', () => {
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(deleteCardPermanently(journal, temp.mediaRoot, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT card_id FROM prep_runs').get()).toEqual({ card_id: null })
    expect([count('prep_runs'), count('prep_levels')]).toEqual([{ n: 1 }, { n: 1 }])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('the account’s delete takes both, and names no count of its own', () => {
    // The delete is the latest journal's: its counts read every table since (0062's routines). The cascade is the schema's.
    migrateDeliberately(journal)
    const counts = deleteAccount(journal, temp.mediaRoot, accountId)
    expect(counts).not.toBeNull()
    expect(Object.keys(counts ?? {}).some((key) => key.includes('prep'))).toBe(false)
    expect([count('prep_runs'), count('prep_levels')]).toEqual([{ n: 0 }, { n: 0 }])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
