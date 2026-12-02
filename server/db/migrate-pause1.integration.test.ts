import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0088 on a journal that already exists** (PAUSE-1, D-1119): one new table, `day_pauses`, five triggers and
 * one index — every other object of the schema as it was, no row read or moved. Every CHECK is tried with a row it refuses
 * and the boundary row it admits; each trigger with a case it lets through and one it refuses; the instants in the two
 * forms the schema takes (with milliseconds and without), compared truly (plan §3, §12.2).
 */
const MIGRATION = '0088_pause1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let otherId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0088-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0087.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
  otherId = createAccount(journal, makeAccount({ name: 'FeneFx-Old', mt5_account_number: 53_196_379 })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

interface Row {
  id: string; account_id: string; broker_day: string; paused_at: string; span: string; ends_at: string; ended_at: string | null; ended_by: string | null
}
/** 14:00 → 14:30 broker on 2026-12-02 (UTC+2): 12:00Z → 12:30Z. */
const row = (extra: Partial<Row> = {}): Row => ({
  id: randomUUID(), account_id: accountId, broker_day: '2026-12-02', paused_at: '2026-12-02T12:00:00.000Z', span: 'TIMED',
  ends_at: '2026-12-02T12:30:00.000Z', ended_at: null, ended_by: null, ...extra,
})
const insert = (values: Row): void => {
  journal.prepare(`INSERT INTO day_pauses (id, account_id, broker_day, paused_at, span, ends_at, ended_at, ended_by)
    VALUES (@id, @account_id, @broker_day, @paused_at, @span, @ends_at, @ended_at, @ended_by)`).run(values)
}
const count = (): number => (journal.prepare('SELECT COUNT(*) AS n FROM day_pauses').get() as { n: number }).n
const schemaOf = (): { type: string; name: string; sql: string | null }[] =>
  journal.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as { type: string; name: string; sql: string | null }[]

describe('0088 on a journal that already exists', () => {
  it('is the one after 0087', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0087_day_tack.sql')
  })

  it('adds the table, its five triggers and its index — and every other object of the schema stays exactly as it was', () => {
    const before = schemaOf()
    const accounts = journal.prepare('SELECT * FROM accounts ORDER BY id').all()
    apply()
    const after = schemaOf()
    expect(after.filter((one) => !before.some((old) => old.type === one.type && old.name === one.name)).map(({ type, name }) => `${type} ${name}`)).toEqual([
      'index idx_day_pauses_account', 'table day_pauses', 'trigger day_pauses_are_facts', 'trigger day_pauses_are_never_replaced', 'trigger day_pauses_end_once',
      'trigger day_pauses_go_only_with_their_account', 'trigger day_pauses_never_overlap',
    ])
    expect(after.filter((one) => before.some((old) => old.type === one.type && old.name === one.name))).toEqual(before)
    expect(journal.prepare('SELECT * FROM accounts ORDER BY id').all()).toEqual(accounts)
    expect(count()).toBe(0)
  })
})

describe('a pause row — each CHECK', () => {
  beforeEach(apply)

  it('takes a pause, open or timed, with or without milliseconds, cut short or not', () => {
    insert(row())
    insert(row({ paused_at: '2026-12-02T13:00:00Z', ends_at: '2026-12-02T13:15:00Z' }))
    insert(row({ paused_at: '2026-12-02T14:00:00.000Z', span: 'UNTIL_RESUMED', ends_at: '2026-12-02T22:00:00.000Z', ended_at: '2026-12-02T14:00:00.000Z', ended_by: 'OWNER' }))
    expect(count()).toBe(3)
  })

  it('day_pause_id_is_an_id', () => {
    expect(() => { insert(row({ id: 'short' })) }).toThrow(/day_pause_id_is_an_id/)
  })

  it('day_pause_day_is_a_day — a real calendar day only', () => {
    expect(() => { insert(row({ broker_day: '2026-02-30' })) }).toThrow(/day_pause_day_is_a_day/)
    expect(() => { insert(row({ broker_day: '2026-12-2' })) }).toThrow(/day_pause_day_is_a_day/)
  })

  it('day_pause_from_is_utc — an instant in UTC, its milliseconds three digits or none (SQLite and Date.parse read it alike)', () => {
    const RULE = /day_pause_from_is_utc/
    for (const bad of ['2026-12-02T14:00:00+02:00', 'yesterday Z', '2026-12-02 12:00:00Z', '2026-12-02T12:00Z', '2026-12-02T12:00:00.0005Z', '2026-12-02T12:00:00.12Z', '2026-12-02T12:00:00.12 Z', '2026-12-02T99:00:00Z']) {
      expect(() => { insert(row({ paused_at: bad })) }, bad).toThrow(RULE)
    }
  })

  it('day_pause_span_is_known', () => {
    expect(() => { insert(row({ span: 'FOREVER' })) }).toThrow(/day_pause_span_is_known/)
  })

  it('day_pause_end_is_utc_and_after_its_start', () => {
    expect(() => { insert(row({ ends_at: '2026-12-02T12:00:00.000Z' })) }).toThrow(/day_pause_end_is_utc_and_after_its_start/)
    expect(() => { insert(row({ ends_at: '2026-12-02T11:59:00.000Z' })) }).toThrow(/day_pause_end_is_utc_and_after_its_start/)
    expect(() => { insert(row({ ends_at: '2026-12-02T14:30:00+02:00' })) }).toThrow(/day_pause_end_is_utc_and_after_its_start/)
    insert(row({ ends_at: '2026-12-02T12:00:00.001Z' }))
  })

  it('day_pause_within_its_day — on its own day, give or take any zone, 25 hours at most', () => {
    const RULE = /day_pause_within_its_day/
    expect(() => { insert(row({ broker_day: '2020-01-01' })) }).toThrow(RULE)
    expect(() => { insert(row({ paused_at: '2026-12-01T00:00:00.000Z', ends_at: '2026-12-02T01:00:00.001Z' })) }).toThrow(RULE) // 25 h and a millisecond
    expect(() => { insert(row({ paused_at: '2026-12-03T23:00:00.000Z', ends_at: '2026-12-04T00:00:00.001Z' })) }).toThrow(RULE) // past the day after
    expect(() => { insert(row({ paused_at: '2026-11-30T23:59:59.999Z', ends_at: '2026-12-01T00:30:00.000Z' })) }).toThrow(RULE) // before the day before
    insert(row({ paused_at: '2026-12-01T00:00:00.000Z', ends_at: '2026-12-02T01:00:00.000Z' })) // a day of 25 hours, from its first instant
    insert(row({ account_id: otherId, paused_at: '2026-12-03T23:00:00.000Z', ends_at: '2026-12-04T00:00:00.000Z' }))
  })

  it('day_pause_cut_short_within_its_span — at or after its start, strictly before its planned end', () => {
    const RULE = /day_pause_cut_short_within_its_span/
    expect(() => { insert(row({ ended_at: '2026-12-02T11:59:59.999Z', ended_by: 'OWNER' })) }).toThrow(RULE)
    expect(() => { insert(row({ ended_at: '2026-12-02T12:30:00.000Z', ended_by: 'OWNER' })) }).toThrow(RULE)
    expect(() => { insert(row({ ended_at: '2026-12-02T12:30:00Z', ended_by: 'OWNER' })) }).toThrow(RULE) // the same instant, without milliseconds
    expect(() => { insert(row({ ended_at: '2026-12-02T12:10:00+00:00', ended_by: 'OWNER' })) }).toThrow(RULE)
    insert(row({ ended_at: '2026-12-02T12:00:00Z', ended_by: 'DAY_END' }))
  })

  it('day_pause_ended_by_is_known, and day_pause_ended_both_or_neither', () => {
    expect(() => { insert(row({ ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'ROLLOVER' })) }).toThrow(/day_pause_ended_by_is_known/)
    expect(() => { insert(row({ ended_at: '2026-12-02T12:10:00.000Z' })) }).toThrow(/day_pause_ended_both_or_neither/)
    expect(() => { insert(row({ ended_by: 'OWNER' })) }).toThrow(/day_pause_ended_both_or_neither/)
  })

  it('belongs to an account, and goes with it (the cascade, foreign keys on)', () => {
    expect(() => { insert(row({ account_id: randomUUID() })) }).toThrow(/FOREIGN KEY/)
    insert(row())
    insert(row({ account_id: otherId }))
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(journal.prepare('SELECT account_id FROM day_pauses').all()).toEqual([{ account_id: otherId }])
  })
})

describe('day_pauses_never_overlap — by effective ends, on both sides, half-open', () => {
  beforeEach(apply)
  const RULE = /day_pauses_never_overlap/

  it('refuses a pause that meets another of its account; another account\'s is its own', () => {
    insert(row())
    expect(() => { insert(row({ paused_at: '2026-12-02T12:29:00.000Z', ends_at: '2026-12-02T12:45:00.000Z' })) }).toThrow(RULE)
    expect(() => { insert(row({ paused_at: '2026-12-02T11:50:00.000Z', ends_at: '2026-12-02T12:00:00.001Z' })) }).toThrow(RULE)
    expect(() => { insert(row({ paused_at: '2026-12-02T11:00:00.000Z', ends_at: '2026-12-02T13:00:00.000Z' })) }).toThrow(RULE)
    insert(row({ account_id: otherId }))
    expect(count()).toBe(2)
  })

  it('takes a pause that begins at the very instant another ended — in either instant form', () => {
    insert(row())
    insert(row({ paused_at: '2026-12-02T12:30:00Z', ends_at: '2026-12-02T12:45:00Z' }))
    insert(row({ paused_at: '2026-12-02T11:45:00Z', ends_at: '2026-12-02T12:00:00Z' }))
    expect(() => { insert(row({ paused_at: '2026-12-02T12:44:59.999Z', ends_at: '2026-12-02T12:50:00.000Z' })) }).toThrow(RULE)
    expect(count()).toBe(3)
  })

  it('the reviewer\'s pair — A 14:00 → 15:00 cut short at 14:10, B 14:20 → 14:40 — in both orders', () => {
    const a = row({ ends_at: '2026-12-02T13:00:00.000Z', ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'OWNER' })
    const b = row({ paused_at: '2026-12-02T12:20:00.000Z', ends_at: '2026-12-02T12:40:00.000Z' })
    insert(a)
    insert(b)
    insert({ ...b, id: randomUUID(), account_id: otherId })
    insert({ ...a, id: randomUUID(), account_id: otherId })
    expect(count()).toBe(4)
  })
})

describe('a pause is a fact, and its end is written once', () => {
  beforeEach(apply)
  const update = (id: string, set: string, values: Record<string, unknown> = {}): void => {
    journal.prepare(`UPDATE day_pauses SET ${set} WHERE id = @id`).run({ ...values, id })
  }

  it('day_pauses_are_facts — no column of what it was is rewritten, not even to its own value', () => {
    const one = row()
    insert(one)
    for (const set of ["paused_at = '2026-12-02T12:01:00.000Z'", "ends_at = '2026-12-02T12:20:00.000Z'", "span = 'TIMED'", "broker_day = '2026-12-02'", `account_id = '${otherId}'`, `id = '${randomUUID()}'`]) {
      expect(() => { update(one.id, set) }).toThrow(/day_pauses_are_facts/)
    }
  })

  it('day_pauses_end_once — its end once; never a second, never taken back', () => {
    const one = row()
    insert(one)
    update(one.id, "ended_at = '2026-12-02T12:10:00.000Z', ended_by = 'OWNER'")
    expect(() => { update(one.id, "ended_at = '2026-12-02T12:11:00.000Z', ended_by = 'OWNER'") }).toThrow(/day_pauses_end_once/)
    expect(() => { update(one.id, "ended_by = 'DAY_END'") }).toThrow(/day_pauses_end_once/)
    expect(() => { update(one.id, 'ended_at = NULL, ended_by = NULL') }).toThrow(/day_pauses_end_once/)
    expect(journal.prepare('SELECT ended_at, ended_by FROM day_pauses').get()).toEqual({ ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'OWNER' })
  })

  it('day_pauses_are_never_replaced — an id once; INSERT OR REPLACE rewrites no fact', () => {
    const one = row({ ended_at: '2026-12-02T12:10:00.000Z', ended_by: 'OWNER' })
    insert(one)
    const RULE = /day_pauses_are_never_replaced/
    expect(() => { insert({ ...one, paused_at: '2026-12-02T14:00:00.000Z', ends_at: '2026-12-02T15:00:00.000Z', ended_at: null, ended_by: null }) }).toThrow(RULE)
    expect(() => {
      journal.prepare(`INSERT OR REPLACE INTO day_pauses (id, account_id, broker_day, paused_at, span, ends_at, ended_at, ended_by)
        VALUES (@id, @account_id, @broker_day, '2026-12-02T14:00:00.000Z', 'TIMED', '2026-12-02T15:00:00.000Z', NULL, NULL)`).run(one)
    }).toThrow(RULE)
    expect(journal.prepare('SELECT paused_at, ended_by FROM day_pauses').all()).toEqual([{ paused_at: one.paused_at, ended_by: 'OWNER' }])
  })

  it('day_pauses_go_only_with_their_account — no lone DELETE takes a day fact away', () => {
    insert(row())
    expect(() => { journal.prepare('DELETE FROM day_pauses').run() }).toThrow(/day_pauses_go_only_with_their_account/)
    expect(count()).toBe(1)
  })

  it('an end the row\'s CHECKs refuse is refused at the UPDATE too', () => {
    const one = row()
    insert(one)
    expect(() => { update(one.id, "ended_at = '2026-12-02T12:30:00.000Z', ended_by = 'OWNER'") }).toThrow(/day_pause_cut_short_within_its_span/)
    expect(() => { update(one.id, "ended_at = '2026-12-02T12:10:00.000Z'") }).toThrow(/day_pause_ended_both_or_neither/)
  })

  it('serves the account\'s rows by its index', () => {
    const plan = journal.prepare("EXPLAIN QUERY PLAN SELECT id FROM day_pauses WHERE account_id = ?").all(accountId) as { detail: string }[]
    expect(plan.map((step) => step.detail).join(' ')).toMatch(/idx_day_pauses_account/)
  })
})
