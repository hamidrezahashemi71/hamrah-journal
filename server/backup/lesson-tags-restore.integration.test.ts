import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { Lesson } from '../../shared/schemas/lesson.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllLessonTags, setLessonTags } from '../repository/lesson-tags.ts'
import { listAllLessons, putBackLesson } from '../repository/lessons.ts'
import { createTag } from '../repository/tags.ts'
import { INSTANT, makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0082 across a backup and a restore** (TAG-2, D-1084): his tags on his lessons come back exactly — any account's,
 * a deleted lesson's, an account's own lesson's; a file from 0059 to 0081 brings its lessons back untagged, as it holds
 * them; a file from before 0059 leaves the library standing and puts back each tag the file brings back — never
 * failing on a lesson the wipe took (data-integrity-reviewer's MAJOR); a damaged file is refused before anything moves.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-11-23T13:00:00+03:30')
const AT = '2026-11-23T12:00:00+03:30'

const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: crypto.randomUUID(), account_id: null, text_fa: 'اول زنده بمان برای فردا.', detail_fa: null, source_kind: 'VIDEO', mentor: 'Toma',
  source_ref: null, from_card_id: null, from_day_review: null, triggers: [], polarity: 'STRENGTH', pinned: false, status: 'ACTIVE',
  created_at: INSTANT, updated_at: INSTANT, deleted_at: null, ...over,
})

function journal() {
  const fene = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_440 })).id
  const alpari = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 53_196_379 })).id
  const video = createTag(temp.db, fene, crypto.randomUUID(), { name: 'ویدیو', colour: 'teal', emoji: null }, INSTANT).id
  const podcast = createTag(temp.db, alpari, crypto.randomUUID(), { name: 'پادکست', colour: 'gold', emoji: '🎧' }, INSTANT).id
  const shared = lesson({ text_fa: 'ورود دوم' })
  const deleted = lesson({ text_fa: 'حذف‌شده' })
  const own = lesson({ text_fa: 'خود حساب', account_id: fene })
  for (const one of [shared, deleted, own]) putBackLesson(temp.db, one)
  setLessonTags(temp.db, shared.id, [video, podcast], AT)
  setLessonTags(temp.db, deleted.id, [podcast], AT)
  setLessonTags(temp.db, own.id, [video], AT)
  temp.db.prepare('UPDATE lessons SET deleted_at = ? WHERE id = ?').run(INSTANT, deleted.id)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW)
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name, 'WORK')
  return { backUp, restore, fene, video, podcast, shared, own }
}

const rewrite = (directory: string, change: (file: Record<string, unknown>) => Record<string, unknown>): void => {
  const file = path.join(directory, 'journal.json')
  fs.writeFileSync(file, JSON.stringify(change(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>)))
}
const without = (...keys: string[]) => (file: Record<string, unknown>) => Object.fromEntries(Object.entries(file).filter(([key]) => !keys.includes(key)))

describe('0082 across a restore', () => {
  it('comes back exactly — any account’s tag, a deleted lesson’s, an account’s own lesson’s, each with its time', () => {
    const { backUp, restore, shared } = journal()
    const before = listAllLessonTags(temp.db)
    expect(before).toHaveLength(4)
    const { name } = backUp().backup
    setLessonTags(temp.db, shared.id, [], AT) // the file replaces the library whole
    restore(name)
    expect(listAllLessonTags(temp.db)).toEqual(before)
  })

  it('brings a file’s lessons back untagged when the file is from 0059 to 0081 — what that file holds', () => {
    const { backUp, restore } = journal()
    const stored = backUp().backup
    rewrite(stored.directory, without('lesson_tags'))
    restore(stored.name)
    expect(listAllLessons(temp.db)).toHaveLength(3)
    expect(listAllLessonTags(temp.db)).toEqual([])
  })

  it('leaves his library standing with a file from before 0059 and puts back each tag the file brings back — an account’s own lesson gone with it, never a failure', () => {
    const { backUp, restore, fene, video, podcast, shared, own } = journal()
    const stored = backUp().backup
    rewrite(stored.directory, without('lessons', 'lesson_impressions', 'lesson_tags'))
    // Made after the backup: a tag the file does not hold, put on the shared lesson.
    const later = createTag(temp.db, fene, crypto.randomUUID(), { name: 'بعدی', colour: 'slate', emoji: null }, INSTANT).id
    setLessonTags(temp.db, shared.id, [video, podcast, later], AT)
    restore(stored.name)
    const after = listAllLessonTags(temp.db)
    expect(after.filter((row) => row.lesson_id === shared.id).map((row) => row.tag_id).sort()).toEqual([video, podcast].sort())
    expect(after.every((row) => row.added_at === AT)).toBe(true) // each as it was
    expect(after.some((row) => row.lesson_id === own.id)).toBe(false) // the account's own lesson went with its account
    expect(after.some((row) => row.tag_id === later)).toBe(false) // a tag the file does not hold is gone
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('refuses, before touching anything, a lesson’s tag twice, of a lesson or a tag the file does not hold', () => {
    const { backUp } = journal()
    const stored = backUp().backup
    const file = JSON.parse(fs.readFileSync(path.join(stored.directory, 'journal.json'), 'utf8')) as Record<string, unknown>
    expect(BackupSchema.safeParse(file).success).toBe(true)
    const rows = file.lesson_tags as Record<string, unknown>[]
    expect(BackupSchema.safeParse({ ...file, lesson_tags: [...rows, rows[0]] }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, lesson_tags: rows.map((row, index) => (index === 0 ? { ...row, lesson_id: crypto.randomUUID() } : row)) }).success).toBe(false)
    expect(BackupSchema.safeParse({ ...file, lesson_tags: rows.map((row, index) => (index === 0 ? { ...row, tag_id: crypto.randomUUID() } : row)) }).success).toBe(false)
    expect(BackupSchema.safeParse(without('lessons', 'lesson_impressions')(file)).success).toBe(false) // tags of lessons the file does not hold
  })
})
