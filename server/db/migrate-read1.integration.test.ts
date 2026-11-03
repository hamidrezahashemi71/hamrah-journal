import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { rowOfCard } from '../repository/card-columns.ts'
import { cardBefore0058 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0058 on a journal that already exists** (READ-1): one column added, NULL on every card, every other column
 * as it was; its CHECK takes a JSON list and nothing else (the runs' fit to the text is `CardSchema`'s). Red-proof: the
 * CHECK dropped from 0058 (the refusals red).
 */
const MIGRATION = '0058_read1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let cardId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0058-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0057.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K' })).id
  const row = cardBefore0058(rowOfCard(makeCard(accountId, { body: 'Higher low.' })))
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO cards (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
  cardId = String(row.id)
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

describe('0058 on a journal that already exists', () => {
  it('is the one after 0057', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0057_live1.sql')
  })

  it('keeps every card as it was, the new column NULL', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0058(card))).toEqual(before)
    expect(cards().map((card) => card.body_marks)).toEqual([null])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('takes a JSON list, and refuses anything else', () => {
    apply()
    const set = (value: string): void => { journal.prepare('UPDATE cards SET body_marks = ? WHERE id = ?').run(value, cardId) }
    set('[{"start":0,"end":6,"bold":true}]')
    expect(() => { set('{"start":0}') }).toThrow(/CHECK constraint failed: body_marks_is_a_list/)
    expect(() => { set('bold 0-6') }).toThrow(/CHECK constraint failed: body_marks_is_a_list/)
  })
})
