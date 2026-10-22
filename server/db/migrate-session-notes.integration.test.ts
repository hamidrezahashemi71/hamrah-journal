import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { SESSION_IDS } from '../../shared/sessions/sessions.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { listSessionNotes, saveSessionNote } from '../repository/session-notes.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'
import { insertCardBefore0043 } from '../test-support/cards-before-0026.ts'

/**
 * **Migration 0039 against a journal that already exists** (FIELD-3, D-637), and `session_notes`' own guarantees held at
 * the table: raw SQL for every CHECK, because a restore inserts rows directly and the constraint is the guarantee.
 */
const MIGRATION = '0039_session_notes.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0039-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0038.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const insert = (db: Db, over: Record<string, unknown> = {}): void => {
  const row = { session: 'london', note: 'فقط بعد از شکست سقف آسیا', updated_at: '2026-10-19T10:00:00+03:30', ...over }
  db.prepare('INSERT INTO session_notes (session, note, updated_at) VALUES (@session, @note, @updated_at)').run(row)
}

describe('0039 on a journal that already exists', () => {
  it('is the one after 0038, and the one before 0040', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0038_day_moods.sql')
    expect(all[all.indexOf(MIGRATION) + 1]).toBe('0040_prop_limits.sql')
  })

  it('keeps every account and card as it was, and starts session_notes empty', () => {
    const account = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    insertCardBefore0043(journal, makeCard(account.id))
    const everything = (): unknown[] => [listAccounts(journal), ...['cards', 'card_revisions', 'day_moods'].map((table) => journal.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all())]
    const before = everything()

    fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
    expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])

    expect(everything()).toEqual(before)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM session_notes').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('session_notes, at the table', () => {
  it.each(SESSION_IDS)('takes a note on %s — the registry and the CHECK name the same five', (session) => {
    expect(() => { insert(temp.db, { session }) }).not.toThrow()
  })

  it('takes 200 characters of Farsi, and a UTC instant', () => {
    expect(() => { insert(temp.db, { note: 'ر'.repeat(200), updated_at: '2026-10-19T06:30:00.000Z' }) }).not.toThrow()
  })

  it.each([
    ['session_note_session_is_known', { session: 'frankfurt' }],
    ['session_note_session_is_known', { session: 'London' }],
    ['session_note_is_one_short_line', { note: 'x'.repeat(201) }],
    ['session_note_is_one_short_line', { note: '' }],
    ['session_note_is_one_short_line', { note: 'two\nlines' }],
    ['session_note_is_one_short_line', { note: 'a\ttab' }],
    ['session_note_is_one_short_line', { note: ' padded' }],
    ['session_note_is_one_short_line', { note: 'padded ' }],
    ['session_note_updated_at_is_an_instant', { updated_at: '2026-10-19' }],
    ['session_note_updated_at_is_an_instant', { updated_at: '2026-10-19T10:00:00' }],
  ])('refuses a row by %s', (constraint, values) => {
    expect(() => { insert(temp.db, values) }).toThrow(refusedBy(constraint))
  })

  it('holds one note per session', () => {
    insert(temp.db)
    expect(() => { insert(temp.db) }).toThrow(/UNIQUE constraint failed: session_notes.session/)
  })

  it('saves in place, removes on an empty line, and outlives an account', () => {
    const account = createAccount(temp.db, makeAccount())
    saveSessionNote(temp.db, 'tokyo', 'آرام', '2026-10-19T09:00:00+03:30')
    expect(saveSessionNote(temp.db, 'tokyo', 'رنج آسیا', '2026-10-19T09:05:00+03:30')).toEqual([
      { session: 'tokyo', note: 'رنج آسیا', updated_at: '2026-10-19T09:05:00+03:30' },
    ])
    deleteAccount(temp.db, temp.mediaRoot, account.id)
    expect(listSessionNotes(temp.db)).toHaveLength(1)
    expect(saveSessionNote(temp.db, 'tokyo', '', '2026-10-19T09:10:00+03:30')).toEqual([])
  })
})
