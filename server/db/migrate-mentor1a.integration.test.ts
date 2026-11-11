import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LessonImpressionSchema, LessonSchema } from '../../shared/schemas/lesson.ts'
import { createAccount, deleteAccount, listAccounts } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently } from '../repository/deleted-cards.ts'
import { insertCardBefore0065 } from '../test-support/cards-before-0026.ts'
import { INSTANT, makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { migrateDeliberately } from '../test-support/migrate.ts'
import { defineForEveryNewAccount, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { openDb, type Db } from './connection.ts'
import { MIGRATIONS_DIR } from './migrate.ts'

/**
 * **Migration 0059 on a journal that already exists** (MENTOR-1A, D-916), and its two tables' guarantees held at the
 * table: raw SQL for every named CHECK — a restore inserts rows directly, and the constraint is the guarantee — with
 * the schema refusing each of the same rows, so the two never drift apart. The impressions' append-only trigger, by its
 * three cases. And what each row goes with: an account takes its own lessons and every impression shown on it; a card
 * destroyed leaves the lesson it gave, without its link; the bin keeps the link.
 */
const MIGRATION = '0059_mentor1a.sql'
const BEFORE = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql') && file < MIGRATION).sort()

let temp: TempDb
let scratch: string
let journal: Db
let accountId: string
let cardId: string

const apply = (): void => {
  fs.copyFileSync(path.join(MIGRATIONS_DIR, MIGRATION), path.join(scratch, MIGRATION))
  expect(migrateDeliberately(journal, scratch)).toEqual([MIGRATION])
}

const insert = (table: string, row: Record<string, unknown>): void => {
  const columns = Object.keys(row)
  journal.prepare(`INSERT INTO ${table} (${columns.join(', ')}) VALUES (${columns.map((column) => `@${column}`).join(', ')})`).run(row)
}

beforeEach(() => {
  temp = makeTempDb()
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-0059-'))
  for (const file of BEFORE) fs.copyFileSync(path.join(MIGRATIONS_DIR, file), path.join(scratch, file))
  journal = openDb(path.join(temp.dataRoot, 'at-0058.db'))
  expect(migrateDeliberately(journal, scratch)).toEqual(BEFORE)
  defineForEveryNewAccount(journal)
  accountId = createAccount(journal, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  cardId = insertCardBefore0065(journal, makeCard(accountId, { body: 'روزهای سبز با تصمیم تمام شدند.' })).id
})

afterEach(() => {
  journal.close()
  temp.cleanup()
  fs.rmSync(scratch, { recursive: true, force: true })
})

const refusedBy = (constraint: string): RegExp => new RegExp(`CHECK constraint failed: ${constraint}`)

const lessonRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('lesson'), account_id: null, text_fa: 'اول زنده بمان برای فردا.', detail_fa: null, source_kind: 'VIDEO', mentor: 'Toma',
  source_ref: 'MENTOR_NOTES_Toma_2026-10-27', from_card_id: null, from_day_review: null, triggers: '["PRE_SESSION","NEAR_DAILY_CAP"]',
  polarity: 'STRENGTH', pinned: 0, status: 'DRAFT', created_at: INSTANT, updated_at: INSTANT, deleted_at: null, ...over,
})
/** The row as the code holds it: the triggers a list, the flag a boolean. */
const asCode = (row: Record<string, unknown>): Record<string, unknown> => ({ ...row, triggers: JSON.parse(String(row.triggers)) as unknown, pinned: row.pinned === 1 ? true : row.pinned === 0 ? false : row.pinned })

let lessonId: string
const impressionRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: testId('seen'), lesson_id: lessonId, account_id: accountId, broker_day: '2026-11-03', slot: 'TODAY_TOP', trigger_code: 'PRE_SESSION',
  shown_at: INSTANT, response: null, responded_at: null, ...over,
})

describe('0059 on a journal that already exists', () => {
  it('is the one after 0058', () => {
    const all = fs.readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith('.sql')).sort()
    expect(BEFORE.at(-1)).toBe('0058_read1.sql')
    expect(all[all.indexOf(MIGRATION) - 1]).toBe('0058_read1.sql')
  })

  it('keeps every account, card and table as it was, starts both tables empty, and adds one trigger', () => {
    const tables = (): unknown => journal.prepare("SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE '%lesson%' ORDER BY name").all()
    const before = [listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]
    apply()
    expect([listAccounts(journal), journal.prepare('SELECT * FROM cards').all(), tables()]).toEqual(before)
    expect(journal.prepare('SELECT (SELECT COUNT(*) FROM lessons) AS l, (SELECT COUNT(*) FROM lesson_impressions) AS i').get()).toEqual({ l: 0, i: 0 })
    // The test journal's own trigger (`defineForEveryNewAccount`) is not the migration's.
    expect(journal.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type = 'trigger' AND name NOT LIKE 'test_%'").all()).toEqual([{ name: 'lesson_impression_is_append_only', tbl_name: 'lesson_impressions' }])
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})

describe('lessons — every rule held by the table, and refused by the schema too', () => {
  beforeEach(apply)

  it('takes a well-formed row, its user 1 by default, and a lesson of 280 characters', () => {
    insert('lessons', lessonRow())
    insert('lessons', lessonRow({ id: testId('long'), text_fa: 'د'.repeat(280), triggers: '[]', from_card_id: cardId, status: 'ACTIVE', pinned: 1 }))
    expect(journal.prepare('SELECT DISTINCT user_id FROM lessons').all()).toEqual([{ user_id: 1 }])
    expect(LessonSchema.safeParse(asCode(lessonRow())).success).toBe(true)
    expect(LessonSchema.safeParse(asCode(lessonRow({ text_fa: 'د'.repeat(280) }))).success).toBe(true)
  })

  it.each([
    ['lesson_id_is_an_id', { id: 'short' }],
    ['lesson_text_is_one_short_line', { text_fa: 'د'.repeat(281) }],
    ['lesson_text_is_one_short_line', { text_fa: ' فاصله' }],
    ['lesson_text_is_one_short_line', { text_fa: 'دو\nخط' }],
    ['lesson_text_is_one_short_line', { text_fa: '' }],
    ['lesson_detail_is_text', { detail_fa: '   ' }],
    ['lesson_detail_is_text', { detail_fa: 'x'.repeat(2001) }],
    ['lesson_source_kind_is_known', { source_kind: 'PODCAST' }],
    ['lesson_mentor_is_one_short_line', { mentor: 'm'.repeat(41) }],
    ['lesson_mentor_is_one_short_line', { mentor: 'Toma ' }],
    ['lesson_source_ref_is_one_line', { source_ref: 'a\rb' }],
    ['lesson_source_ref_is_one_line', { source_ref: 'r'.repeat(301) }],
    ['lesson_from_day_review_is_a_day', { from_day_review: '3 Nov' }],
    ['lesson_triggers_are_a_list', { triggers: '{"code":"PRE_SESSION"}' }],
    ['lesson_polarity_is_known', { polarity: 'HOLD' }],
    ['lesson_pinned_is_a_flag', { pinned: 2 }],
    ['lesson_status_is_known', { status: 'DELETED' }],
    ['lesson_created_at_is_an_instant', { created_at: 'today' }],
    ['lesson_updated_at_is_an_instant', { updated_at: '2026-11-03T09:00:00' }],
    ['lesson_deleted_at_is_an_instant', { deleted_at: 'yesterday' }],
    ['lesson_has_one_source_at_most', { from_card_id: 'CARD', from_day_review: '2026-11-03' }],
  ])('refuses a row breaking %s', (constraint, over) => {
    const row = constraint === 'lesson_has_one_source_at_most' ? lessonRow({ ...over, from_card_id: cardId }) : lessonRow(over)
    expect(() => { insert('lessons', row) }).toThrow(refusedBy(constraint))
    expect(LessonSchema.safeParse(asCode(row)).success).toBe(false)
  })

  it('refuses, in the schema, a code the registry does not hold, or one given twice — which the table holds only as a list', () => {
    expect(LessonSchema.safeParse(asCode(lessonRow({ triggers: '["RANDOM"]' }))).success).toBe(false)
    expect(LessonSchema.safeParse(asCode(lessonRow({ triggers: '["PRE_SESSION","PRE_SESSION"]' }))).success).toBe(false)
  })

  it('refuses a lesson of an account or a card the journal does not hold', () => {
    expect(() => { insert('lessons', lessonRow({ account_id: testId('nobody') })) }).toThrow(/FOREIGN KEY constraint failed/)
    expect(() => { insert('lessons', lessonRow({ from_card_id: testId('nocard') })) }).toThrow(/FOREIGN KEY constraint failed/)
  })
})

describe('lesson_impressions — every rule held by the table, the schema too, and append-only', () => {
  beforeEach(() => {
    apply()
    lessonId = testId('lesson')
    insert('lessons', lessonRow({ id: lessonId }))
  })

  it('takes a well-formed row, answered or not', () => {
    insert('lesson_impressions', impressionRow())
    insert('lesson_impressions', impressionRow({ id: testId('answered'), response: 'USEFUL', responded_at: INSTANT }))
    expect(LessonImpressionSchema.safeParse(impressionRow()).success).toBe(true)
  })

  it.each([
    ['lesson_impression_id_is_an_id', { id: 'short' }],
    ['lesson_impression_broker_day_is_a_day', { broker_day: 'Monday' }],
    ['lesson_impression_slot_is_a_code', { slot: 'today top' }],
    ['lesson_impression_slot_is_a_code', { slot: '' }],
    ['lesson_impression_trigger_is_a_code', { trigger_code: 'pre_session' }],
    ['lesson_impression_shown_at_is_an_instant', { shown_at: 'at noon' }],
    ['lesson_impression_response_is_known', { response: 'LIKED', responded_at: INSTANT }],
    ['lesson_impression_responded_at_is_an_instant', { response: 'USEFUL', responded_at: 'later' }],
    ['lesson_impression_response_has_its_time', { response: 'NOT_NOW' }],
    ['lesson_impression_response_has_its_time', { responded_at: INSTANT }],
  ])('refuses a row breaking %s', (constraint, over) => {
    expect(() => { insert('lesson_impressions', impressionRow(over)) }).toThrow(refusedBy(constraint))
    expect(LessonImpressionSchema.safeParse(impressionRow(over)).success).toBe(false)
  })

  it('takes a well-shaped code in the table that only the registry refuses — a new code is never a migration', () => {
    insert('lesson_impressions', impressionRow({ slot: 'DESKTOP_TOAST', trigger_code: 'RANDOM' }))
    expect(LessonImpressionSchema.safeParse(impressionRow({ slot: 'DESKTOP_TOAST', trigger_code: 'RANDOM' })).success).toBe(false)
  })

  it('lets an unanswered impression take its response once, and refuses every other change', () => {
    const id = testId('once')
    insert('lesson_impressions', impressionRow({ id }))
    const appendOnly = /lesson_impressions is append-only/
    expect(() => journal.prepare('UPDATE lesson_impressions SET slot = ? WHERE id = ?').run('TRADE_CARD', id)).toThrow(appendOnly)
    expect(() => journal.prepare('UPDATE lesson_impressions SET shown_at = ? WHERE id = ?').run('2026-11-03T10:00:00+03:30', id)).toThrow(appendOnly)
    journal.prepare('UPDATE lesson_impressions SET response = ?, responded_at = ? WHERE id = ?').run('USEFUL', INSTANT, id)
    expect(() => journal.prepare('UPDATE lesson_impressions SET response = ?, responded_at = ? WHERE id = ?').run('NOT_NOW', INSTANT, id)).toThrow(appendOnly)
    expect(journal.prepare('SELECT slot, response FROM lesson_impressions WHERE id = ?').get(id)).toEqual({ slot: 'TODAY_TOP', response: 'USEFUL' })
  })
})

describe('what each goes with', () => {
  beforeEach(() => {
    apply()
    lessonId = testId('lesson')
    insert('lessons', lessonRow({ id: lessonId, from_card_id: cardId }))
  })

  it('an account takes its own lessons and every impression shown on it; the journal’s lessons stay, unlinked from its cards', () => {
    const own = testId('own')
    insert('lessons', lessonRow({ id: own, account_id: accountId, text_fa: 'درس خود حساب' }))
    insert('lesson_impressions', impressionRow())
    insert('lesson_impressions', impressionRow({ id: testId('own-seen'), lesson_id: own }))
    // The delete is the latest journal's: its counts read every table since (0062's routines). The cascade is the schema's.
    migrateDeliberately(journal)
    expect(deleteAccount(journal, temp.mediaRoot, accountId)).toMatchObject({ lessons: 1 })
    expect(journal.prepare('SELECT id, from_card_id FROM lessons').all()).toEqual([{ id: lessonId, from_card_id: null }])
    expect(journal.prepare('SELECT COUNT(*) AS n FROM lesson_impressions').get()).toEqual({ n: 0 })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })

  it('a lesson takes its impressions', () => {
    insert('lesson_impressions', impressionRow())
    journal.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId)
    expect(journal.prepare('SELECT COUNT(*) AS n FROM lesson_impressions').get()).toEqual({ n: 0 })
  })

  it('the bin keeps a lesson’s card; its permanent delete leaves the lesson, without the link', () => {
    expect(deleteCard(journal, cardId, INSTANT)).not.toBeNull()
    expect(journal.prepare('SELECT from_card_id FROM lessons WHERE id = ?').get(lessonId)).toEqual({ from_card_id: cardId })
    expect(deleteCardPermanently(journal, temp.mediaRoot, cardId)).not.toBeNull()
    expect(journal.prepare('SELECT from_card_id FROM lessons WHERE id = ?').get(lessonId)).toEqual({ from_card_id: null })
    expect(journal.pragma('foreign_key_check')).toEqual([])
  })
})
