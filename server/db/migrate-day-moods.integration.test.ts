import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { insertCardBefore0043 } from '../test-support/cards-before-0026.ts'

/**
 * **Migration 0038 against a journal that already exists** (FIELD-1F, D-612), and `day_moods`' own guarantees held at
 * the table: raw SQL for every CHECK, because a restore inserts rows directly and the constraint is the guarantee.
 */
const MIGRATION = '0038_day_moods.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0038-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0037.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const moodRow = (accountId: string, over: Record<string, unknown> = {}) => ({
  id: testId('mood'), account_id: accountId, broker_day: '2026-10-18', at: '2026-10-18T06:12:00.000Z', mood: 'CALM', note: 'خواب خوب', ...over,
})
const insert = (db: Db, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  db.prepare(`INSERT INTO day_moods (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

describe('0038 on a journal that already exists', () => {
  // It was the last until 0039 (FIELD-3); `migrate-session-notes` now holds which is last.
  it('is the one after 0037, and the one before 0039', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0037_card_revisions.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0039_session_notes.sql')
  })

  it('keeps every account, card and revision as it was, and starts day_moods empty', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    insertCardBefore0043(journal, makeCard(account.id))
    const everything = (): unknown[] => [listAccounts(journal), ...['cards', 'card_revisions', 'day_contexts'].map((table) => journal.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all())]
    const before = everything()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(everything()).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM day_moods').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('day_moods, at the table', () => {
  const raw = (over: Record<string, unknown>): void => { insert(temp.db, moodRow(createAccount(temp.db, makeAccount()).id, over)) }

  it.each([
    ['a CALM mood with a note', {}],
    ['no note, as NULL', { note: null }],
    ['80 characters of Farsi', { note: 'ر'.repeat(80) }],
  ])('takes %s', (_label, values) => {
    expect(() => { raw(values) }).not.toThrow()
  })

  it.each(['CALM', 'CONFIDENT', 'IMPATIENT', 'HESITANT', 'GREEDY', 'ANGRY', 'TIRED', 'BORED'])('takes %s', (mood) => {
    expect(() => { raw({ mood }) }).not.toThrow()
  })

  it.each([
    ['day_mood_id_is_an_id', { id: 'short' }],
    ['day_mood_day_is_a_day', { broker_day: '18 Oct' }],
    ['day_mood_is_known', { mood: 'HAPPY' }],
    ['day_mood_is_known', { mood: 'calm' }],
    ['day_mood_at_is_utc', { at: '2026-10-18' }],
    ['day_mood_at_is_utc', { at: '2026-10-18T09:42:00+03:30' }],
    ['day_mood_at_is_utc', { at: '2026-10-18T09:42:00' }],
    ['day_mood_note_is_one_short_line', { note: 'x'.repeat(81) }],
    ['day_mood_note_is_one_short_line', { note: '' }],
    ['day_mood_note_is_one_short_line', { note: 'two\nlines' }],
    ['day_mood_note_is_one_short_line', { note: 'a\ttab' }],
    ['day_mood_note_is_one_short_line', { note: ' padded' }],
    ['day_mood_note_is_one_short_line', { note: 'padded ' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { raw(values) }).toThrow(refusedBy(constraint))
  })

  it('refuses a mood of an account that does not exist', () => {
    expect(() => { insert(temp.db, moodRow(testId('acc'))) }).toThrow(/FOREIGN KEY constraint failed/)
  })

  it('keeps every change as its own row', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, moodRow(account.id))
    insert(temp.db, moodRow(account.id, { mood: 'IMPATIENT', at: '2026-10-18T07:40:00.000Z' }))
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM day_moods WHERE account_id = ?').get(account.id)).toEqual({ n: 2 })
  })

  it('goes with its account', () => {
    const account = createAccount(temp.db, makeAccount())
    insert(temp.db, moodRow(account.id))
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM day_moods').get()).toEqual({ n: 0 })
  })
})
