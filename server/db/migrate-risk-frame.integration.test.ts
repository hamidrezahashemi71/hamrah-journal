import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { DEFINITIONS_BEFORE_0027, definitionBefore0027 } from '../../shared/definitions-before-0027.ts'
import { InstrumentSchema } from '../../shared/schemas/instrument.ts'
import { createAccount } from '../repository/accounts.ts'
import { getInstrument } from '../repository/instruments.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { before0094 } from '../test-support/instrument-row.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0094 on a journal that already exists, and what its two columns hold** (RISK-FRAME-1, D-1207): two nullable
 * columns on `instruments` — every existing row NULL, no other object touched, no row moved — and each of the three CHECKs
 * asked by raw SQL: on rows written BEFORE 0094 ran (an UPDATE of one column judged against the other, which SQLite does
 * for a CHECK added by ALTER), and on the latest schema (a restore inserts rows directly). What the table takes, the row's
 * schema takes, and what it refuses the schema refuses — so a backup's pre-flight refuses a frame before a restore writes.
 *
 * Red-proofs, each against this file alone: `instrument_trade_risk_within_day_cap` taken out of the DDL; the range CHECK
 * on `day_loss_max_bp` taken out.
 */
const MIGRATION = '0094_risk_frame.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-12-17T12:00:00+03:30'
const FRAME_COLUMNS = ['risk_per_trade_bp', 'day_loss_max_bp'] as const

const insertRow = (db: Db, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO instruments (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}
/** What the table says to a statement: 'taken', or the constraint it names. */
const said = (run: () => void): string => {
  try {
    run()
    return 'taken'
  } catch (error) {
    return (error as Error).message.replace('CHECK constraint failed: ', '')
  }
}

let temp: TempDb
beforeEach(() => { temp = makeTempDb('none') })
afterEach(() => { temp.cleanup() })

describe('0094 on a journal that already exists', () => {
  let scratch: string
  let journal: Db
  let accountId: string
  beforeEach(() => {
    scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0094-'))
    for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
    journal = openDb(path.join(temp.dataRoot, 'at-0093.db'))
    expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
    accountId = createAccount(journal, makeAccount({ name: 'Alpari-25K' })).id
    for (const figures of DEFINITIONS_BEFORE_0027) insertRow(journal, before0094(definitionBefore0027(accountId, figures, AT)))
  })
  afterEach(() => {
    journal.close()
    fs.rmSync(scratch, { recursive: true, force: true })
  })
  const schema = (): { name: string; sql: string | null }[] => journal.prepare('SELECT name, sql FROM sqlite_master ORDER BY type, name').all() as { name: string; sql: string | null }[]
  const everything = (): Record<string, Record<string, unknown>[]> => {
    const tables = (journal.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations' ORDER BY name").all() as { name: string }[]).map((row) => row.name)
    return Object.fromEntries(tables.map((table) => [table, journal.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[]]))
  }
  const apply = (): void => {
    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
  }

  it('is the one after 0093', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0093_scan.sql')
  })

  it('adds two columns to instruments, NULL on every row it finds — and changes no other object and no row', () => {
    const [objects, before] = [schema(), everything()]
    expect(before.instruments).toHaveLength(2)
    apply()

    // Only the table's own statement changed: no index, trigger or view was added, dropped or rewritten.
    expect(schema().filter((object) => object.name !== 'instruments')).toEqual(objects.filter((object) => object.name !== 'instruments'))
    expect(schema().map((object) => object.name)).toEqual(objects.map((object) => object.name))
    expect(everything()).toEqual({ ...before, instruments: (before.instruments ?? []).map((row) => ({ ...row, risk_per_trade_bp: null, day_loss_max_bp: null })) })
    const columns = (journal.pragma('table_info(instruments)') as { name: string; type: string; notnull: number; dflt_value: unknown }[]).slice(-2)
    expect(columns.map(({ name, type, notnull, dflt_value }) => ({ name, type, notnull, dflt_value }))).toEqual(FRAME_COLUMNS.map((name) => ({ name, type: 'INTEGER', notnull: 0, dflt_value: 'NULL' })))
    expect(journal.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND sql LIKE '%risk_per_trade_bp%'").all()).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
    expect(journal.pragma('integrity_check')).toEqual([{ integrity_check: 'ok' }])
    // And the row it found reads as one with no frame — by its own columns: a journal stopped at 0094 is not today's
    // repository's to read once a later migration adds a column (data-integrity-reviewer).
    expect(journal.prepare("SELECT risk_per_trade_bp, day_loss_max_bp FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").get(accountId)).toEqual({ risk_per_trade_bp: null, day_loss_max_bp: null })
  })

  it('judges one column set alone against the other, on a row written before it ran', () => {
    apply()
    const set = (column: string, value: unknown): string =>
      said(() => journal.prepare(`UPDATE instruments SET ${column} = ? WHERE account_id = ? AND symbol = 'XAUUSD'`).run(value, accountId))

    expect(set('risk_per_trade_bp', 50)).toBe('taken')
    expect(set('day_loss_max_bp', 100)).toBe('taken')
    expect(set('risk_per_trade_bp', 150)).toBe('instrument_trade_risk_within_day_cap') // the trade's risk alone, past the day's cap
    expect(set('day_loss_max_bp', 40)).toBe('instrument_trade_risk_within_day_cap') // the day's cap alone, under the trade's risk
    expect(set('risk_per_trade_bp', 100)).toBe('taken') // equal is within
    expect(set('day_loss_max_bp', null)).toBe('taken') // no cap holds nothing against the risk
    expect(set('risk_per_trade_bp', 10_000)).toBe('taken')
    expect(journal.prepare("SELECT risk_per_trade_bp, day_loss_max_bp FROM instruments WHERE symbol = 'XAUUSD'").get()).toEqual({ risk_per_trade_bp: 10_000, day_loss_max_bp: null })
    expect(journal.prepare("SELECT risk_per_trade_bp, day_loss_max_bp FROM instruments WHERE symbol = 'US30'").get()).toEqual({ risk_per_trade_bp: null, day_loss_max_bp: null })
  })
})

describe('what the two columns hold, on the latest schema', () => {
  let accountId: string
  beforeEach(() => { accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-25K' })).id })

  const row = (frame: Record<string, unknown>): Record<string, unknown> => ({ ...definitionBefore0027(accountId, DEFINITIONS_BEFORE_0027[0], AT), ...frame })
  /** Whether the table takes the row — and, when it does not, what it names. A taken row is removed again. */
  const asked = (frame: Record<string, unknown>): string =>
    said(() => {
      insertRow(temp.db, row(frame))
      temp.db.prepare('DELETE FROM instruments WHERE account_id = ?').run(accountId)
    })
  const parsed = (frame: Record<string, unknown>): boolean => InstrumentSchema.safeParse(row(frame)).success

  it('takes no frame, either one alone, both, the bounds and a risk equal to its cap — and so does the row’s schema', () => {
    for (const frame of [
      { risk_per_trade_bp: null, day_loss_max_bp: null }, { risk_per_trade_bp: 50, day_loss_max_bp: null }, { risk_per_trade_bp: null, day_loss_max_bp: 100 },
      { risk_per_trade_bp: 50, day_loss_max_bp: 100 }, { risk_per_trade_bp: 1, day_loss_max_bp: 1 }, { risk_per_trade_bp: 10_000, day_loss_max_bp: 10_000 },
    ]) {
      expect([asked(frame), parsed(frame)], JSON.stringify(frame)).toEqual(['taken', true])
    }
  })

  it.each([
    ['a risk of 0', { risk_per_trade_bp: 0 }, 'instrument_risk_per_trade_bp_in_range'],
    ['a risk of 10001', { risk_per_trade_bp: 10_001 }, 'instrument_risk_per_trade_bp_in_range'],
    ['a risk of 1.5', { risk_per_trade_bp: 1.5 }, 'instrument_risk_per_trade_bp_in_range'],
    ['a risk as a word', { risk_per_trade_bp: 'half' }, 'instrument_risk_per_trade_bp_in_range'],
    ['a negative risk', { risk_per_trade_bp: -50 }, 'instrument_risk_per_trade_bp_in_range'],
    ['a cap of 0', { day_loss_max_bp: 0 }, 'instrument_day_loss_max_bp_in_range'],
    ['a cap of 10001', { day_loss_max_bp: 10_001 }, 'instrument_day_loss_max_bp_in_range'],
    ['a cap of 1.5', { day_loss_max_bp: 1.5 }, 'instrument_day_loss_max_bp_in_range'],
    ['a cap as a word', { day_loss_max_bp: 'all' }, 'instrument_day_loss_max_bp_in_range'],
    ['a risk above its cap', { risk_per_trade_bp: 150, day_loss_max_bp: 100 }, 'instrument_trade_risk_within_day_cap'],
  ])('refuses %s, by name, and the row’s schema refuses it too', (_what, frame, constraint) => {
    expect(asked(frame)).toBe(constraint)
    expect(parsed(frame)).toBe(false)
  })

  it('stores a whole number written as text as the number (INTEGER affinity), which the repository reads as its own', () => {
    insertRow(temp.db, row({ risk_per_trade_bp: '50', day_loss_max_bp: ' 70' }))
    expect(temp.db.prepare('SELECT typeof(risk_per_trade_bp) AS risk, typeof(day_loss_max_bp) AS cap FROM instruments').get()).toEqual({ risk: 'integer', cap: 'integer' })
    expect(getInstrument(temp.db, accountId, 'XAUUSD')).toMatchObject({ risk_per_trade_bp: 50, day_loss_max_bp: 70 })
  })
})
