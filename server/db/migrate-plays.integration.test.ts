import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createSetup } from '../repository/setups.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0070 on a journal that already exists** (PLAY-1A, D-991): one column on `setups`, NULL on every row, every
 * other column as it was. The table holds the rule itself: TREND or RANGE only, and never on "no setup". Red-proof,
 * against this file alone: `no_setup_has_no_day_context` dropped from 0070 — "no setup" took a trend-day mark.
 */
const MIGRATION = '0070_plays.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const AT = '2026-11-13T09:00:00.000Z'

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0070-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0069.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  // A setup he made, as a journal at 0069 holds one: every column but the new one.
  journal.prepare(`INSERT INTO setups (id, name, version, description, own_exit_plan, rr_min_hundredths, retired_at, created_at, updated_at)
    VALUES ('p1', 'PLAY-1', '1', 'SP2L on a trend day', 1, 200, NULL, ?, ?)`).run(AT, AT)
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
const rows = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM setups ORDER BY id').all() as Record<string, unknown>[]
const mark = (id: string, word: unknown): void => {
  journal.prepare('UPDATE setups SET day_context = ? WHERE id = ?').run(word, id)
}

describe('0070 on a journal that already exists', () => {
  it('is the one after 0069', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0069_green4.sql')
  })

  it('keeps every setup as it was, the new column null', () => {
    const before = rows()
    apply()
    expect(rows().map((row) => Object.fromEntries(Object.entries(row).filter(([column]) => column !== 'day_context')))).toEqual(before)
    expect(rows().map((row) => row.day_context)).toEqual([null, null, null])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('a setup’s day mark — day_context', () => {
  it('takes TREND and RANGE on a setup he named, and goes back to null', () => {
    apply()
    for (const word of ['TREND', 'RANGE', null]) {
      mark('p1', word)
      expect(rows().find((row) => row.id === 'p1')?.day_context).toBe(word)
    }
  })

  it('refuses another word, and any mark on "no setup"', () => {
    apply()
    for (const word of ['UP', 'trend', 'PLAY_1', '']) expect(() => { mark('p1', word) }).toThrow(/day_context_is_known/)
    expect(() => { mark('NONE', 'TREND') }).toThrow(/no_setup_has_no_day_context/)
  })

  it('is written by the one writer with the setup — a new one carries its mark from the first save', () => {
    migrateDeliberately(journal) // the writer is the latest journal's: it reads 0092's batches for what is in use (D-1189)
    const made = createSetup(journal, 'p2', { name: 'PLAY-2', version: '0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: 'RANGE', checklist: [] }, AT)
    expect(made.day_context).toBe('RANGE')
    expect(rows().find((row) => row.id === 'p2')?.day_context).toBe('RANGE')
  })
})
