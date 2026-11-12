import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { createAccount } from '../repository/accounts.ts'
import { getCard } from '../repository/cards.ts'
import { cardBefore0066, insertCardBefore0066 } from '../test-support/cards-before-0026.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0066 on a journal that already exists** (NOTE-1A, D-965): one column added, NULL on every card, every other
 * column as it was — and a backup taken before it restores with none; a JSON list or nothing. Red-proof: the CHECK dropped
 * from 0066 (the non-list case red).
 */
const MIGRATION = '0066_note1a.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()
const NOW = new Date('2026-11-12T10:00:00+03:30')

let temp: TempDb
let scratch: string
let journal: Db
let noteId: string

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0066-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0065.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  const accountId = createAccount(journal, makeAccount({ name: 'Alpari 25K', mt5_account_number: 53_238_766 })).id
  insertCardBefore0066(journal, makeCard(accountId, { kind: 'PLAN', body: 'OR-L buy' }))
  noteId = insertCardBefore0066(journal, makeCard(accountId, { kind: 'NOTE', timeframe: null, body: 'Part 1\n* a line he typed  \nMore.' })).id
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
const setBlocks = (value: string | null): void => { journal.prepare('UPDATE cards SET body_blocks = ? WHERE id = ?').run(value, noteId) }

describe('0066 on a journal that already exists', () => {
  it('is the one after 0065', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0065_plan_lines.sql')
  })

  it('keeps every card as it was, the new column NULL — and a backup from before it restores with none', () => {
    const before = cards()
    apply()
    expect(cards().map((card) => cardBefore0066(card))).toEqual(before)
    expect(cards().map((card) => card.body_blocks)).toEqual([null, null])
    expect(journal.pragma('foreign_key_check')).toEqual([])

    setBlocks(JSON.stringify([{ line: 0, block: 'heading' }]))
    migrateDeliberately(journal) // the latest schema before the backup: a backup reads 0067's ref (NOTE-1B)
    const stored = takeBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW).backup
    // A backup carries them, and a restore gives them back exactly (`data-integrity-reviewer`'s m5).
    setBlocks(null)
    restoreBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(getCard(journal, noteId)?.body_blocks).toEqual([{ line: 0, block: 'heading' }])
    const file = path.join(stored.directory, 'journal.json')
    const backup = JSON.parse(fs.readFileSync(file, 'utf8')) as { cards: object[] }
    fs.writeFileSync(file, JSON.stringify({ ...backup, cards: backup.cards.map((one) => cardBefore0066(one)) }))
    restoreBackup(journal, temp.backupsRoot, temp.mediaRoot, NOW, stored.name)
    expect(getCard(journal, noteId)?.body_blocks).toBeNull()
    expect(getCard(journal, noteId)?.body).toBe('Part 1\n* a line he typed  \nMore.')
  })

  it('holds a JSON list or nothing', () => {
    apply()
    setBlocks(JSON.stringify([{ line: 1, block: 'bullet' }]))
    setBlocks(null)
    expect(() => { setBlocks('{"line":0}') }).toThrow(/CHECK constraint failed: body_blocks_is_a_list/)
    expect(() => { setBlocks('not json') }).toThrow(/CHECK constraint failed: body_blocks_is_a_list/)
  })
})
