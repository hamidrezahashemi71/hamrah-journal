import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { insertCardBefore0051 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0047 against a journal that already has reminders in it** (WAIT-1, D-785…), and the two tables' guarantees
 * at the table: raw SQL, because a restore inserts rows directly.
 *
 * Red-proofs, each against this file alone: the copy dropping `snoozed_until`; `reminder_has_one_owner` removed;
 * `uq_wait_task_doing` removed; the seeds' INSERT removed — each turned a case below red.
 */
const MIGRATION = '0047_wait1.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0047-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0046.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)
const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const REMINDER = `id, card_id, due_at, repeat, channel_browser, channel_telegram, status, snoozed_until, fired_at, late,
  telegram_state, telegram_attempts, telegram_next_at, created_at, updated_at`

/** A note with one reminder in each shape the pass leaves: snoozed and sent, fired late and failed, done. */
function remindersAt0046(db: Db): void {
  const account = createAccount(db, makeAccount())
  const notes = [1, 2, 3].map((n) => insertCardBefore0051(db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { body: `note ${String(n)}` })))
  const insert = db.prepare(`INSERT INTO reminders (${REMINDER}) VALUES (?, ?, ?, 'daily', 1, 1, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`)
  insert.run('00000000-0000-4000-8000-0000000000a1', notes[0]?.id, INSTANT, 'snoozed', '2026-09-10T08:10:00+03:30', INSTANT, 0, 'sent', 1, INSTANT, INSTANT)
  insert.run('00000000-0000-4000-8000-0000000000a2', notes[1]?.id, INSTANT, 'fired', null, INSTANT, 1, 'failed', 2, INSTANT, INSTANT)
  insert.run('00000000-0000-4000-8000-0000000000a3', notes[2]?.id, INSTANT, 'done', null, null, 0, null, 0, INSTANT, INSTANT)
}

const SEEDS = [
  ['مرور یک درس از کتابخانه', 'STUDY', 10], ['پنج دقیقه تنفس / کشش', 'BODY', 5], ['یک بخش از SP2L v2 را بازنویسی کن', 'PROJECT', 20],
  ['یک ویدیوی Hougaard/Steenbarger', 'STUDY', 20], ['کارت‌های دیروز را دوباره بخوان، نه چارت', 'STUDY', 10], ['آب، غذا، پنجره', 'LIFE', 5],
  ['یک آیتم صف را بازخوانی کن', 'PROJECT', 15], ['پیاده‌روی کوتاه', 'BODY', 15],
]

describe('0047 on a journal that already exists', () => {
  it('is the one after 0046', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0046_survive1.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0046_survive1.sql')
  })

  it('copies every reminder unchanged, owned by its note and by no task', () => {
    remindersAt0046(journal)
    const before = journal.prepare('SELECT * FROM reminders ORDER BY id').all() as Record<string, unknown>[]
    apply()
    expect(journal.prepare('SELECT * FROM reminders ORDER BY id').all()).toEqual(before.map((row) => ({ ...row, wait_task_id: null })))
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('keeps a note’s reminder going with its note, and one open reminder per note', () => {
    remindersAt0046(journal)
    apply()
    const open = journal.prepare("SELECT card_id FROM reminders WHERE id = '00000000-0000-4000-8000-0000000000a1'").get() as { card_id: string }
    expect(() => journal.prepare(`INSERT INTO reminders (${REMINDER}) VALUES ('00000000-0000-4000-8000-0000000000a4', ?, ?, 'none', 1, 0, 'pending', NULL, NULL, 0, NULL, 0, NULL, ?, ?)`)
      .run(open.card_id, INSTANT, INSTANT, INSTANT)).toThrow(/UNIQUE constraint failed/)
    journal.prepare('DELETE FROM cards WHERE id = ?').run(open.card_id)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 2 })
  })

  it('seeds his eight tasks once, in his order, to do, of no account', () => {
    apply()
    const rows = journal.prepare('SELECT title, kind, minutes, status, account_id, order_index FROM wait_tasks ORDER BY order_index').all()
    expect(rows).toEqual(SEEDS.map(([title, kind, minutes], index) => ({ title, kind, minutes, status: 'TODO', account_id: null, order_index: index + 1 })))
    // Applied once: the runner records it, and a second run applies nothing.
    expect(migrateDeliberately(journal, scratch)).toEqual([])
    expect(journal.prepare('SELECT COUNT(*) AS n FROM wait_tasks').get()).toEqual({ n: 8 })
  })
})

describe('the tables, at the table', () => {
  const task = (id: string, status: string, started: string | null, done: string | null) =>
    () => temp.db.prepare(`INSERT INTO wait_tasks (id, account_id, title, note, kind, minutes, status, order_index, created_at, started_at, done_at)
      VALUES (?, NULL, 'x', '', 'NONE', 10, ?, 99, ?, ?, ?)`).run(id, status, INSTANT, started, done)
  const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

  it('holds a task’s times to its state', () => {
    expect(task(id(1), 'TODO', INSTANT, null)).toThrow(refusedBy('wait_task_started_has_its_time'))
    expect(task(id(2), 'DOING', null, null)).toThrow(refusedBy('wait_task_started_has_its_time'))
    expect(task(id(3), 'DONE', INSTANT, null)).toThrow(refusedBy('wait_task_done_has_its_time'))
    expect(task(id(4), 'SKIPPED', null, INSTANT)).toThrow(refusedBy('wait_task_done_has_its_time'))
    // The review counts a task by its first ten characters: his day — so never a 'Z' instant.
    expect(task(id(8), 'DONE', INSTANT, '2026-10-27T21:00:00Z')).toThrow(refusedBy('wait_task_done_at_is_his_instant'))
    for (const [n, status, started, done] of [[5, 'TODO', null, null], [6, 'DONE', INSTANT, INSTANT], [7, 'SKIPPED', null, null]] as const) {
      expect(task(id(n), status, started, done)).not.toThrow()
    }
  })

  it('lets one task be under way at a time', () => {
    expect(task(id(1), 'DOING', INSTANT, null)).not.toThrow()
    expect(task(id(2), 'DOING', INSTANT, null)).toThrow(/UNIQUE constraint failed/)
  })

  it('refuses minutes outside 5 … 30, an unknown kind, and a blank or long title', () => {
    const insert = (column: 'title' | 'kind' | 'minutes', value: unknown) => () => {
      const row: Record<string, unknown> = { title: 'x', kind: 'NONE', minutes: 10, [column]: value }
      temp.db.prepare(`INSERT INTO wait_tasks (id, account_id, title, note, kind, minutes, status, order_index, created_at)
        VALUES (@id, NULL, @title, '', @kind, @minutes, 'TODO', 1, @at)`).run({ ...row, id: id(9), at: INSTANT })
    }
    for (const minutes of [4, 31, 7.5]) expect(insert('minutes', minutes)).toThrow(refusedBy('wait_task_minutes_in_range'))
    expect(insert('kind', 'WORK')).toThrow(refusedBy('wait_task_kind_is_known'))
    for (const title of ['', '   ', 'ب'.repeat(81)]) expect(insert('title', title)).toThrow(refusedBy('wait_task_title_is_short'))
  })

  it('gives a reminder exactly one owner, and takes a task’s reminder with the task', () => {
    expect(task(id(1), 'DOING', INSTANT, null)).not.toThrow()
    const account = createAccount(temp.db, makeAccount())
    const note = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE), 'as-recorded')
    const reminder = (n: number, card: string | null, owner: string | null) => () => temp.db.prepare(`INSERT INTO reminders (id, card_id, wait_task_id, due_at, repeat,
      channel_browser, channel_telegram, status, late, telegram_attempts, created_at, updated_at) VALUES (?, ?, ?, ?, 'none', 1, 1, 'pending', 0, 0, ?, ?)`)
      .run(id(100 + n), card, owner, INSTANT, INSTANT, INSTANT)
    expect(reminder(1, null, null)).toThrow(refusedBy('reminder_has_one_owner'))
    expect(reminder(2, note.id, id(1))).toThrow(refusedBy('reminder_has_one_owner'))
    expect(reminder(3, null, id(1))).not.toThrow()
    expect(reminder(4, null, id(1))).toThrow(/UNIQUE constraint failed/)
    temp.db.prepare('DELETE FROM wait_tasks WHERE id = ?').run(id(1))
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM reminders').get()).toEqual({ n: 0 })
  })
})
