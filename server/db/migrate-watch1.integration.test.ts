import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { brokerMidnight } from '../../shared/broker-day.ts'
import { DayWatchRowSchema } from '../../shared/schemas/day-watch.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0064 on a journal that already exists** (WATCH-1, D-955): one new table, nothing else touched; every CHECK
 * by name in raw SQL — a restore inserts rows directly, and the constraint is the guarantee — with the schema refusing
 * each of the same rows, so the two cannot drift apart. And it goes with its account.
 */
const MIGRATION = '0064_watch1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-11'
const at = (minute: number, day = DAY): number => brokerMidnight(day) + minute * 60

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const insert = (row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO day_watch (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0064-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0063.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const watchRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  account_id: accountId, broker_day: DAY, first_read_time: at(570), last_read_time: at(913), clock_reads: 2,
  detector_minutes: 282, last_detector_time: at(913), ...over,
})
const CLOCK_ONLY = { first_read_time: null, last_read_time: null, detector_minutes: 0, last_detector_time: null }

describe('0064 on a journal that already exists', () => {
  it('is the one after 0063', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0063_sigc_shadow.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0063_sigc_shadow.sql')
  })

  it('keeps every account and every table as it was, and starts the new one empty', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name <> 'day_watch' AND name NOT LIKE 'sqlite_autoindex_day_watch%' ORDER BY name").all()
    const before = [listAccounts(journal), tables()]
    apply()
    expect([listAccounts(journal), tables()]).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_watch').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('day_watch — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it.each([
    ['a whole day', {}],
    ['a row a clock reading alone made', { ...CLOCK_ONLY, clock_reads: 1 }],
    ['a day looked at, the detector never reached', { last_read_time: at(600), detector_minutes: 0, last_detector_time: null, clock_reads: 0 }],
  ])('takes %s', (_, over) => {
    insert(watchRow(over))
    expect(DayWatchRowSchema.safeParse(watchRow(over)).success).toBe(true)
  })

  it.each([
    ['day_watch_account_is_an_id', { account_id: 'a' }],
    ['day_watch_day_is_a_day', { broker_day: '2026-02-30' }],
    ['day_watch_first_read_is_a_minute', { first_read_time: at(570) + 1 }],
    ['day_watch_last_read_is_a_minute', { last_read_time: at(913) - 1 }],
    ['day_watch_clock_reads_is_a_count', { clock_reads: -1 }],
    ['day_watch_detector_minutes_is_a_count', { detector_minutes: 1441 }],
    ['day_watch_last_detector_is_a_minute', { last_detector_time: at(913) + 30 }],
    ['day_watch_reads_go_together', { last_read_time: null }],
    ['day_watch_reads_in_order', { first_read_time: at(914), last_detector_time: null, detector_minutes: 0 }],
    ['day_watch_reads_on_its_day', { first_read_time: at(570, '2026-11-10') }],
    ['day_watch_detector_count_goes_with_its_minute', { last_detector_time: null }],
    ['day_watch_detector_within_the_reads', { last_detector_time: at(560) }],
    ['day_watch_detector_within_the_reads', { ...CLOCK_ONLY, detector_minutes: 1, last_detector_time: at(640) }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert(watchRow(over)) }).toThrow(refusedBy(constraint))
    expect(DayWatchRowSchema.safeParse(watchRow(over)).success).toBe(false)
  })

  it('holds one row per account and broker day', () => {
    insert(watchRow())
    expect(() => { insert(watchRow({ clock_reads: 5 })) }).toThrow(/UNIQUE constraint failed: day_watch\.account_id, day_watch\.broker_day/)
  })
})

describe('it goes with its account', () => {
  beforeEach(apply)

  it('the account takes it, and nothing is left behind', () => {
    insert(watchRow())
    migrateDeliberately(journal) // the delete counts what every later migration holds (0082's lesson_tags, D-1084)
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).not.toBeNull()
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_watch').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
