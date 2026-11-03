import type { LessonTrigger } from '../../shared/lessons/triggers.ts'
import { LessonSchema, type Lesson, type LessonEdit, type LessonInput, type LessonStatus } from '../../shared/schemas/lesson.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `lessons` (migration 0059, MENTOR-1A, D-916). The library is the journal's: a lesson of no account is
 * every account's, and `account_id` is kept for an account's own, which no press writes yet. `user_id` is never named
 * here — its default is the only value it holds.
 *
 * **No delete** (scope-warden, D-918): every read leaves out a row with `deleted_at` set, and nothing here sets it —
 * 1C's «discard» brings the delete and its undo. Archive (ARCHIVED) is how a lesson leaves sight. Only the restore
 * clears the table, to put a backup's library in its place.
 */
const COLUMNS = [
  'id', 'account_id', 'text_fa', 'detail_fa', 'source_kind', 'mentor', 'source_ref', 'from_card_id', 'from_day_review', 'triggers',
  'polarity', 'pinned', 'status', 'created_at', 'updated_at', 'deleted_at',
] as const
const SELECT = COLUMNS.join(', ')
const LIVE = 'deleted_at IS NULL'

/** A row as SQLite holds it — the triggers a JSON list, pinned 0/1 — read into a lesson the schema has judged. */
function fromRow(raw: unknown): Lesson {
  const row = raw as Record<string, unknown>
  return LessonSchema.parse({ ...row, triggers: JSON.parse(String(row.triggers)) as unknown, pinned: row.pinned === 1 })
}

const toRow = (lesson: Lesson): Record<string, unknown> => ({ ...lesson, triggers: JSON.stringify(lesson.triggers), pinned: lesson.pinned ? 1 : 0 })

/**
 * The library as the page draws it: every lesson not deleted, newest first; lessons made in one press (an import) in
 * the order they were read.
 */
export function listLessons(db: Db): Lesson[] {
  return db.prepare(`SELECT ${SELECT} FROM lessons WHERE ${LIVE} ORDER BY unixepoch(created_at) DESC, rowid`).all().map(fromRow)
}

export function getLesson(db: Db, id: string): Lesson | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM lessons WHERE id = ? AND ${LIVE}`).get(id)
  return raw === undefined ? null : fromRow(raw)
}

/** A lesson he wrote — on the page, or from a card or a reviewed day — of no account. */
export function createLesson(db: Db, input: LessonInput, at: string, newId: () => string): Lesson {
  const lesson: Lesson = { id: newId(), account_id: null, ...input, created_at: at, updated_at: at, deleted_at: null }
  putBackLesson(db, lesson)
  return lesson
}

/** His words and fields changed; where it came from stays. Null when there is no such lesson (or it is deleted). */
export function updateLesson(db: Db, id: string, edit: LessonEdit, at: string): Lesson | null {
  const lesson = getLesson(db, id)
  if (lesson === null) return null
  const next = LessonSchema.parse({ ...lesson, ...edit, updated_at: at })
  db.prepare(
    `UPDATE lessons SET text_fa = @text_fa, detail_fa = @detail_fa, source_kind = @source_kind, mentor = @mentor, source_ref = @source_ref,
       triggers = @triggers, polarity = @polarity, pinned = @pinned, status = @status, updated_at = @updated_at
     WHERE id = @id AND ${LIVE}`,
  ).run(toRow(next))
  return next
}

/** «فعال کردن» / «بایگانی» on a draft's row — its status alone. */
export function setLessonStatus(db: Db, id: string, status: LessonStatus, at: string): Lesson | null {
  const changed = db.prepare(`UPDATE lessons SET status = ?, updated_at = ? WHERE id = ? AND ${LIVE}`).run(status, at, id).changes === 1
  return changed ? getLesson(db, id) : null
}

/** A lesson an import read — the fields a file may give. */
export type LessonDraft = Readonly<Omit<LessonEdit, 'status' | 'pinned' | 'triggers'>> & { readonly triggers: readonly LessonTrigger[] }

/** What an import writes: each a DRAFT of no account, in the order read. Inside the caller's transaction. */
export function insertDrafts(db: Db, drafts: readonly LessonDraft[], at: string, newId: () => string): void {
  for (const { text_fa, detail_fa, source_kind, mentor, source_ref, triggers, polarity } of drafts) {
    putBackLesson(db, {
      id: newId(), account_id: null, text_fa, detail_fa, source_kind, mentor, source_ref, from_card_id: null, from_day_review: null, triggers: [...triggers],
      polarity, pinned: false, status: 'DRAFT', created_at: at, updated_at: at, deleted_at: null,
    })
  }
}

/** Every text the library holds, archived and drafts included — what an import does not write twice. */
export function heldTexts(db: Db): Set<string> {
  return new Set(db.prepare(`SELECT text_fa FROM lessons WHERE ${LIVE}`).pluck().all() as string[])
}

/** The backup's read: every row, deleted ones too — a restore without them would lose them. */
export function listAllLessons(db: Db): Lesson[] {
  return db.prepare(`SELECT ${SELECT} FROM lessons ORDER BY rowid`).all().map(fromRow)
}

export function putBackLesson(db: Db, lesson: Lesson): void {
  db.prepare(`INSERT INTO lessons (${SELECT}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(toRow(LessonSchema.parse(lesson)))
}

/** Each lesson's card, deleted lessons too — read by a restore before its wipe SET NULLs them (D-917). */
export function listLessonCardLinks(db: Db): { readonly id: string; readonly card: string }[] {
  return db.prepare('SELECT id, from_card_id AS card FROM lessons WHERE from_card_id IS NOT NULL ORDER BY rowid').all() as { id: string; card: string }[]
}

/** A link the restore's wipe took, put back once its card is in again — what was there, so `updated_at` stays. */
export function relinkLesson(db: Db, id: string, card: string): void {
  db.prepare('UPDATE lessons SET from_card_id = ? WHERE id = ? AND from_card_id IS NULL AND from_day_review IS NULL').run(card, id)
}

/** The restore's, before a backup's library is put in its place: the impressions go with it (CASCADE). */
export function clearLessons(db: Db): void {
  db.prepare('DELETE FROM lessons').run()
}
