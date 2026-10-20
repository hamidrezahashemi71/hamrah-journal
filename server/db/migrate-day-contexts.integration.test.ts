import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { insertCardBefore0036 } from '../test-support/cards-before-0026.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0033 against a journal that already has accounts, cards, guard settings and setups in it** (CTX-1,
 * D-559, D-560), and `day_contexts`' own guarantees held at the table: raw SQL for every CHECK, because a restore
 * inserts rows directly and the constraint is the guarantee.
 */
const MIGRATION = '0033_day_contexts.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0033-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0032.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
const contextRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('ctx'), account_id: accountId, day: '2026-10-14', context: 'DOWN', set_at: INSTANT, note: 'زیر سقف دیروز', ...over,
})

describe('0033 on a journal that already exists', () => {
  it('is the one after 0032, and the one before 0034', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0032_price_alerts_news_telegram.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0034_position_level_moves.sql')
  })

  it('keeps every account and card, starts day_contexts empty, and gives a saved guard row his v1 weights', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    insertCardBefore0036(journal, makeCard(account.id))
    journal.prepare('INSERT INTO account_guard_settings (account_id, drawdown_max_bp, updated_at) VALUES (?, 300, ?)').run(account.id, INSTANT)
    const everything = (): unknown[] => [listAccounts(journal), journal.prepare('SELECT * FROM cards ORDER BY id').all()]
    const before = everything()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(everything()).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_contexts').get()).toEqual({ n: 0 })
    expect(journal.prepare('SELECT ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp FROM account_guard_settings').get())
      .toEqual({ ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 5_000, news_weight_bp: 5_000 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  /** One default, two places: the SQL's DEFAULT and `DEFAULT_GUARD_SETTINGS` must say the same thing. */
  it('gives an existing row exactly what an account with no row is sized by', () => {
    const saved = createAccount(journal, makeAccount())
    const unsaved = createAccount(journal, makeAccount())
    journal.prepare('INSERT INTO account_guard_settings (account_id, updated_at) VALUES (?, ?)').run(saved.id, INSTANT)
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    migrateDeliberately(journal, scratch)

    // Read at the table: the repository names every column of the last migration (0040's too), and this journal is at 0033.
    const row = journal.prepare('SELECT ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp FROM account_guard_settings WHERE account_id = ?').get(saved.id)
    const { ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp } = DEFAULT_GUARD_SETTINGS
    expect(row).toEqual({ ctx_with_bp, ctx_range_bp, ctx_against_bp, news_weight_bp })
    expect(journal.prepare('SELECT COUNT(*) AS n FROM account_guard_settings WHERE account_id = ?').get(unsaved.id)).toEqual({ n: 0 })
  })

  it('leaves every setup with no least R:R of its own', () => {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    migrateDeliberately(journal, scratch)
    expect(journal.prepare('SELECT id, rr_min_hundredths FROM setups ORDER BY id').all())
      .toEqual([{ id: 'NONE', rr_min_hundredths: null }, { id: 'SP2L@1.0', rr_min_hundredths: null }])
  })
})

describe('day_contexts, at the table', () => {
  const raw = (over: Record<string, unknown>): void => {
    insert(temp.db, 'day_contexts', contextRow(createAccount(temp.db, makeAccount()).id, over))
  }

  it.each([
    ['a DOWN call', {}],
    ['an UP call with an empty note', { context: 'UP', note: '' }],
    ['a RANGE call stamped in UTC', { context: 'RANGE', set_at: '2026-10-14T06:13:00Z' }],
    ['120 characters of Farsi', { note: 'ر'.repeat(120) }],
  ])('takes %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each([
    ['day_context_id_is_an_id', { id: 'short' }],
    ['day_context_day_is_a_day', { day: '14 Oct' }],
    ['day_context_is_known', { context: 'SIDEWAYS' }],
    ['day_context_is_known', { context: 'up' }],
    ['day_context_set_at_is_an_instant', { set_at: '2026-10-14' }],
    ['day_context_set_at_is_an_instant', { set_at: '2026-10-14T09:43:00' }],
    ['day_context_note_is_one_short_line', { note: 'x'.repeat(121) }],
    ['day_context_note_is_one_short_line', { note: 'two\nlines' }],
    ['day_context_note_is_one_short_line', { note: ' padded' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('refuses a NULL note — an empty note is the empty text', () => {
    expect(() => { raw({ note: null }) }).toThrow(/NOT NULL constraint failed: day_contexts.note/)
  })

  it('keeps a change as a second row: two calls of one day both stand', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'day_contexts', contextRow(account.id, { set_at: '2026-10-14T08:10:00+03:30' }))
    insert(temp.db, 'day_contexts', contextRow(account.id, { context: 'RANGE', set_at: '2026-10-14T09:43:00+03:30' }))
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM day_contexts WHERE account_id = ?').get(account.id)).toEqual({ n: 2 })
  })

  it('goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, 'day_contexts', contextRow(account.id))
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM day_contexts').get()).toEqual({ n: 0 })
  })
})

describe('the weights and the setup minimum, at the table', () => {
  it.each(['ctx_with_bp', 'ctx_range_bp', 'ctx_against_bp', 'news_weight_bp'])('refuses %s outside 0 … 10000', (column) => {
    const account = createAccount(temp.db, makeAccount())
    expect(() => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, 10001, ?)`).run(account.id, INSTANT))
      .toThrow(refusedBy(`${column}_in_range`))
    expect(() => temp.db.prepare(`INSERT INTO account_guard_settings (account_id, ${column}, updated_at) VALUES (?, -1, ?)`).run(account.id, INSTANT))
      .toThrow(refusedBy(`${column}_in_range`))
  })

  it('refuses a setup minimum of zero', () => {
    expect(() => temp.db.prepare("UPDATE setups SET rr_min_hundredths = 0 WHERE id = 'SP2L@1.0'").run()).toThrow(refusedBy('setup_rr_min_is_positive'))
  })
})
