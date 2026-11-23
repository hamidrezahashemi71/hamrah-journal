import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Lesson } from '../../shared/schemas/lesson.ts'
import { createAccount } from '../repository/accounts.ts'
import { putBackLesson } from '../repository/lessons.ts'
import { createTag } from '../repository/tags.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0082 on a journal that already exists** (TAG-2, D-1084): one new table, `lesson_tags`, and its index —
 * every lesson and every tag as it was, nothing back-filled (a lesson reads as carrying no tag). Raw SQL for the CHECK
 * by its name, the PRIMARY KEY, both foreign keys and both cascades: a restore inserts rows directly.
 */
const MIGRATION = '0082_lesson_tags.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let tagId: string
let lessonId: string

const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: testId('lesson'), account_id: null, text_fa: 'اول زنده بمان برای فردا.', detail_fa: null, source_kind: 'VIDEO', mentor: 'Toma',
  source_ref: null, from_card_id: null, from_day_review: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
  created_at: INSTANT, updated_at: INSTANT, deleted_at: null, ...over,
})

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0082-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0081.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  expect(BEFORE.at(-1)).toBe('0081_plan_chart_lines.sql')
  // Neither `tags` (0036) nor `lessons` (0059) changed since, so today's writers write them as a journal at 0081 holds them.
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 })).id
  tagId = createTag(journal, accountId, testId('video'), { name: 'ویدیو', colour: 'teal', emoji: null }, INSTANT).id
  const made = lesson()
  lessonId = made.id
  putBackLesson(journal, made)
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
const put = (over: Record<string, unknown> = {}): void => {
  journal.prepare('INSERT INTO lesson_tags (lesson_id, tag_id, added_at) VALUES (@lesson_id, @tag_id, @added_at)').run({ lesson_id: lessonId, tag_id: tagId, added_at: INSTANT, ...over })
}
const rows = (): unknown[] => journal.prepare('SELECT * FROM lesson_tags ORDER BY lesson_id, tag_id').all()

describe('0082 — lesson_tags (D-1084)', () => {
  it('adds the one table and its index, and changes no row — nothing is back-filled', () => {
    const before = { lessons: journal.prepare('SELECT * FROM lessons ORDER BY id').all(), tags: journal.prepare('SELECT * FROM tags ORDER BY id').all() }
    apply()
    expect({ lessons: journal.prepare('SELECT * FROM lessons ORDER BY id').all(), tags: journal.prepare('SELECT * FROM tags ORDER BY id').all() }).toEqual(before)
    expect(rows()).toEqual([])
    expect(journal.prepare("SELECT type, name FROM sqlite_master WHERE tbl_name = 'lesson_tags' ORDER BY name").all()).toEqual([
      { type: 'index', name: 'idx_lesson_tags_tag' }, { type: 'table', name: 'lesson_tags' }, { type: 'index', name: 'sqlite_autoindex_lesson_tags_1' },
    ])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('holds its check by name, each pair once, and both parents', () => {
    apply()
    for (const added_at of ['2026-11-23 10:00', 'yesterday', '2026-11-23T10:00:00']) {
      expect(() => { put({ added_at }) }).toThrow(/CHECK constraint failed: lesson_tag_added_at_is_an_instant/)
    }
    put()
    expect(() => { put() }).toThrow(/UNIQUE constraint failed: lesson_tags.lesson_id, lesson_tags.tag_id/)
    expect(() => { put({ lesson_id: testId('none') }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { put({ tag_id: testId('none') }) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(rows()).toHaveLength(1)
  })

  it('goes with its lesson, and with its tag — the lesson stays when the tag goes with its account', () => {
    apply()
    put()
    journal.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)
    expect(rows()).toEqual([])
    expect(journal.prepare('SELECT id FROM lessons').all()).toEqual([{ id: lessonId }])
    const other = createAccount(journal, makeAccount({ name: 'Alpari', mt5_account_number: 53_196_379 })).id
    tagId = createTag(journal, other, testId('podcast'), { name: 'پادکست', colour: 'gold', emoji: null }, INSTANT).id
    put()
    journal.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId)
    expect(rows()).toEqual([])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
