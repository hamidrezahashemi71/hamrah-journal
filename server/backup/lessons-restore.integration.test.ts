import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { Lesson } from '../../shared/schemas/lesson.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { listAllImpressions, putBackImpression } from '../repository/lesson-impressions.ts'
import { createLesson, listAllLessons, putBackLesson } from '../repository/lessons.ts'
import { INSTANT, makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0059 across a backup and a restore** (MENTOR-1A, D-916): the library and its log come back exactly — a lesson
 * promoted from a card with its link, one archived, one deleted (kept), an account's own, an impression answered; a
 * file from before 0059 leaves his library standing (the journal's, as the waiting list is); a damaged file is refused
 * before anything is touched.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-07T02:00:00+03:30')

const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: crypto.randomUUID(), account_id: null, text_fa: 'اول زنده بمان برای فردا.', detail_fa: null, source_kind: 'VIDEO', mentor: 'Toma',
  source_ref: null, from_card_id: null, from_day_review: null, triggers: ['PRE_SESSION'], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
  created_at: INSTANT, updated_at: INSTANT, deleted_at: null, ...over,
})

function journal() {
  const accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 })).id
  const card = createCard(temp.db, makeCard(accountId, { body: 'ورود دوم روی کندل سیگنال.' }), 'as-recorded')
  const promoted = createLesson(temp.db, {
    text_fa: 'بهترین ورودهایت ورود دوم بودند.', detail_fa: 'از کارت تحلیل', source_kind: 'OWN_JOURNAL', mentor: 'خودم', source_ref: null,
    triggers: ['PRE_SESSION', 'PLANNED_WIN'], polarity: 'STRENGTH', pinned: true, status: 'ACTIVE', from_card_id: card.id, from_day_review: null,
  }, INSTANT, () => crypto.randomUUID())
  putBackLesson(temp.db, lesson({ status: 'ARCHIVED', from_day_review: '2026-10-20', text_fa: 'از مرور' }))
  putBackLesson(temp.db, lesson({ deleted_at: INSTANT, text_fa: 'حذف‌شده' }))
  putBackLesson(temp.db, lesson({ account_id: accountId, text_fa: 'خود حساب', polarity: 'WEAKNESS' }))
  putBackImpression(temp.db, {
    id: crypto.randomUUID(), lesson_id: promoted.id, account_id: accountId, broker_day: '2026-11-03', slot: 'TODAY_TOP', trigger_code: 'PRE_SESSION',
    shown_at: INSTANT, response: 'USEFUL', responded_at: INSTANT,
  })
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
  return { backUp, restore, card, promoted }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}

describe('0059 across a restore', () => {
  it('comes back exactly — every lesson, a deleted one too, with its link, and every impression', () => {
    const { backUp, restore } = journal()
    const before = { lessons: listAllLessons(temp.db), impressions: listAllImpressions(temp.db) }
    expect([before.lessons.length, before.impressions.length]).toEqual([4, 1])
    const { name } = backUp()
    putBackLesson(temp.db, lesson({ text_fa: 'نوشته بعد از پشتیبان' })) // the file replaces the library whole
    restore(name)
    expect({ lessons: listAllLessons(temp.db), impressions: listAllImpressions(temp.db) }).toEqual(before)
  })

  it('leaves his library standing with a file from before 0059, each lesson linked again to the card the file brings back', () => {
    const { backUp, restore, card, promoted } = journal()
    const stored = backUp()
    rewrite(stored.directory, (file) => Object.fromEntries(Object.entries(file).filter(([key]) => key !== 'lessons' && key !== 'lesson_impressions')))
    // Written after the backup: a card the file does not hold, and a lesson promoted from it.
    const accountId = card.account_id
    const later = createCard(temp.db, makeCard(accountId, { body: 'بعد از پشتیبان' }), 'as-recorded')
    const orphaned = lesson({ text_fa: 'از کارتی که فایل ندارد', from_card_id: later.id })
    putBackLesson(temp.db, orphaned)
    const before = listAllLessons(temp.db).filter((one) => one.account_id === null)
    restore(stored.name)
    const after = listAllLessons(temp.db)
    expect(after.map((one) => one.text_fa)).toEqual(['بهترین ورودهایت ورود دوم بودند.', 'از مرور', 'حذف‌شده', 'از کارتی که فایل ندارد'])
    // The card the file brings back is the lesson's again, `updated_at` untouched: what was there, put back (D-917).
    expect(after[0]).toEqual(before.find((one) => one.id === promoted.id))
    expect(after[0]).toMatchObject({ from_card_id: card.id })
    // A card the file does not hold is gone, so its lesson stays, unlinked.
    expect(after.find((one) => one.id === orphaned.id)).toMatchObject({ from_card_id: null, text_fa: 'از کارتی که فایل ندارد' })
    // An account's own lesson, and every impression, went with the accounts the file replaces.
    expect(after.some((one) => one.account_id !== null)).toBe(false)
    expect(listAllImpressions(temp.db)).toEqual([])
  })

  it('refuses, before touching anything, a lesson of a card or an account the file does not hold, an impression of a lesson it does not, and a lesson twice', () => {
    const { backUp } = journal()
    const stored = backUp()
    const file = JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8')) as Record<string, unknown>
    expect(BackupSchema.safeParse(file).success).toBe(true)
    const lessons = file.lessons as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, lessons: lessons.map((row) => (row.from_card_id === null ? row : { ...row, from_card_id: crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, lessons: lessons.map((row) => ({ ...row, account_id: row.account_id === null ? null : crypto.randomUUID() })) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, lessons: lessons.filter((row) => row.from_card_id === null) }).success).toBe(false) // its impression's lesson is gone
    expect(BackupSchema.safeParse({ ...file, lessons: [...lessons, lessons[0]] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, lessons: lessons.map((row) => ({ ...row, triggers: ['RANDOM'] })) }).success).toBe(false)
  })
})
