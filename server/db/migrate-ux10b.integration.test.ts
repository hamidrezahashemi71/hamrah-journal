import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0075 on a journal that already exists** (UX-10B, D-1019): two columns on `day_contexts`, NULL on every row
 * — where a call came from, and the moment an adopted re-check measured. Nothing is back-filled: who made a call before
 * 0075 was never recorded. Rows are seeded BEFORE it applies, because an empty table hides a CHECK its rows would fail.
 *
 * Red-proofs, each against this file alone, each by changing one CHECK of 0075: the pair compared with `=` instead of
 * `IS`; `day_context_measured_before_set` taken out; `day_context_source_is_known` taken out.
 */
const MIGRATION = '0075_ux10b.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const DAY = '2026-11-17'
const SET_AT = `${DAY}T12:00:00+03:30`

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let serial = 0

const insertOld = (context: string, setAt: string): void => {
  serial += 1
  journal.prepare('INSERT INTO day_contexts (id, account_id, day, context, set_at, note) VALUES (?, ?, ?, ?, ?, ?)')
    .run(`00000000-0000-4000-8000-${String(serial).padStart(12, '0')}`, accountId, DAY, context, setAt, '')
}
const insertNew = (source: unknown, measuredAt: unknown, setAt = SET_AT): void => {
  serial += 1
  journal.prepare('INSERT INTO day_contexts (id, account_id, day, context, set_at, note, source, measured_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(`00000000-0000-4000-8000-${String(serial).padStart(12, '0')}`, accountId, DAY, 'UP', setAt, '', source, measuredAt)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0075-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0074.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K' })).id
  // A day as 0074 holds it: instants in both shapes the table takes.
  insertOld('DOWN', `${DAY}T09:30:00+03:30`)
  insertOld('RANGE', `${DAY}T08:00:00Z`)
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
const rows = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM day_contexts ORDER BY rowid').all() as Record<string, unknown>[]

describe('0075 on a journal that already exists', () => {
  it('is the one after 0074', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0074_ux10c.sql')
  })

  it('keeps every call exactly, and adds the two as NULL — no source guessed', () => {
    const before = rows()
    expect(before).toHaveLength(2)
    apply()
    expect(rows()).toEqual(before.map((row) => ({ ...row, source: null, measured_at: null })))
  })

  it('a source is one of the three', () => {
    apply()
    for (const source of ['OWNER', 'PROPOSAL']) expect(() => { insertNew(source, null) }, source).not.toThrow()
    expect(() => { insertNew('RECHECK', `${DAY}T11:59:00+03:30`) }).not.toThrow()
    for (const bad of ['owner', 'RECHECKED', '', 1]) expect(() => { insertNew(bad, null) }, String(bad)).toThrow(/day_context_source_is_known/)
  })

  it('a measured moment stands on a re-check and on nothing else — a row with no source included', () => {
    apply()
    expect(() => { insertNew('RECHECK', null) }).toThrow(/day_context_measured_only_on_a_recheck/)
    expect(() => { insertNew('OWNER', `${DAY}T11:59:00+03:30`) }).toThrow(/day_context_measured_only_on_a_recheck/)
    expect(() => { insertNew('PROPOSAL', `${DAY}T11:59:00+03:30`) }).toThrow(/day_context_measured_only_on_a_recheck/)
    expect(() => { insertNew(null, `${DAY}T11:59:00+03:30`) }).toThrow(/day_context_measured_only_on_a_recheck/)
  })

  it('a measured moment is an instant with an offset', () => {
    apply()
    for (const bad of ['yesterday', `${DAY}T11:59:00`, '2026-13-45T11:59:00Z', 1_763_000_000]) {
      expect(() => { insertNew('RECHECK', bad) }, String(bad)).toThrow(/day_context_measured_at_is_an_instant/)
    }
    expect(() => { insertNew('RECHECK', `${DAY}T08:29:00Z`) }).not.toThrow()
  })

  it('a re-check is measured at or before its adoption — compared as instants, to the fraction', () => {
    apply()
    expect(() => { insertNew('RECHECK', SET_AT) }).not.toThrow()
    expect(() => { insertNew('RECHECK', `${DAY}T12:00:01+03:30`) }).toThrow(/day_context_measured_before_set/)
    expect(() => { insertNew('RECHECK', `${DAY}T12:00:00.100+03:30`) }).toThrow(/day_context_measured_before_set/)
    // The same wall clock in another offset is an earlier or later instant, never compared as text.
    expect(() => { insertNew('RECHECK', `${DAY}T08:30:01Z`) }).toThrow(/day_context_measured_before_set/)
    expect(() => { insertNew('RECHECK', `${DAY}T08:29:59Z`) }).not.toThrow()
  })

  it('leaves out a re-check by `IS NOT`, which keeps every call from before 0075', () => {
    apply()
    insertNew('RECHECK', `${DAY}T11:59:00+03:30`)
    insertNew('OWNER', null)
    const count = (where: string): number => (journal.prepare(`SELECT COUNT(*) AS n FROM day_contexts WHERE ${where}`).get() as { n: number }).n
    expect(count("source IS NOT 'RECHECK'")).toBe(3)
    expect(count("source <> 'RECHECK'")).toBe(1) // the reason the readers must not write it this way
  })
})
