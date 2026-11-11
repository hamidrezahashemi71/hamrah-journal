import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { cardBefore0065, insertCardBefore0065 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0065 on a journal that already exists** (PLAN-LINES-1, D-961): one column added, 0 on every card, every
 * other column as it was; 0 or 1, and 1 only on a #plan. Red-proof: the kind CHECK dropped from 0065 (the #note refusal red).
 */
const MIGRATION = '0065_plan_lines.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let planId: string
let noteId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0065-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0064.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  planId = insertCardBefore0065(journal, makeCard(accountId, { kind: 'PLAN', body: 'OR-L buy' })).id
  noteId = insertCardBefore0065(journal, makeCard(accountId, { body: 'Higher low.' })).id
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
const cards = (): Record<string, unknown>[] => journal.prepare('SELECT * FROM cards ORDER BY id').all() as Record<string, unknown>[]
const mark = (id: string, value: number): void => { journal.prepare('UPDATE cards SET show_on_chart = ? WHERE id = ?').run(value, id) }

describe('0065 on a journal that already exists', () => {
  it('is the one after 0064', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0064_watch1.sql')
  })

  it('keeps every card as it was, the new column 0', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0065(card))).toEqual(before)
    expect(cards().map((card) => card.show_on_chart)).toEqual([0, 0])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('takes 0 or 1 on a #plan, and 1 on nothing else', () => {
    apply()
    mark(planId, 1)
    mark(planId, 0)
    mark(noteId, 0)
    expect(() => { mark(planId, 2) }).toThrow(/CHECK constraint failed: show_on_chart_is_a_flag/)
    expect(() => { mark(noteId, 1) }).toThrow(/CHECK constraint failed: show_on_chart_only_on_a_plan/)
  })
})
