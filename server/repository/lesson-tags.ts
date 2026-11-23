import { LessonTagAccountSchema, LessonTagSchema, type LessonTag, type LessonTagsView } from '../../shared/schemas/lesson-tag.ts'
import { TagSchema } from '../../shared/schemas/tag.ts'
import type { Db } from '../db/connection.ts'
import { getLesson } from './lessons.ts'
import { TagRefused } from './tags.ts'

/**
 * All SQL for `lesson_tags` (migration 0082, TAG-2, D-1084). **A lesson takes any account's tag** (his plan-mode ruling,
 * 2026-11-23): the library is the journal's, his tags are per account, and the lessons page offers every account's. So
 * nothing here reads `lessons.account_id` — both parents cascade, and no row can outlive either. **Tagging is not a
 * lesson edit**: nothing here moves a lesson's `updated_at` (D-594's rule).
 *
 * The one writer of `lesson_tags` outside a restore. Stamps arrive as arguments — this layer has no clock (rule 8).
 */

const TAG_COLUMNS = 't.id, t.account_id, t.name, t.colour, t.emoji, t.archived_at, t.sort_order, t.created_at'

/** The journal's order of tags: its accounts as they are listed (`listAccounts`), then his order within each. */
const TAG_ORDER = 'a.created_at, a.id, t.sort_order, t.id'

/**
 * **What the lessons page and the form read**: the accounts that hold a tag, every tag (archived ones too, for their
 * chips), and each live lesson's tags in the journal's order. A lesson marked deleted keeps its rows and is left out.
 */
export function readLessonTags(db: Db): LessonTagsView {
  const accounts = db
    .prepare('SELECT a.id, a.name, a.archived_at FROM accounts a WHERE EXISTS (SELECT 1 FROM tags t WHERE t.account_id = a.id) ORDER BY a.created_at, a.id')
    .all()
    .map((row) => LessonTagAccountSchema.parse(row))
  const list = db.prepare(`SELECT ${TAG_COLUMNS} FROM tags t JOIN accounts a ON a.id = t.account_id ORDER BY ${TAG_ORDER}`).all().map((row) => TagSchema.parse(row))
  const rows = db
    .prepare(`SELECT lt.lesson_id, lt.tag_id FROM lesson_tags lt
               JOIN lessons l ON l.id = lt.lesson_id AND l.deleted_at IS NULL
               JOIN tags t ON t.id = lt.tag_id JOIN accounts a ON a.id = t.account_id
               ORDER BY lt.lesson_id, ${TAG_ORDER}`)
    .all() as { lesson_id: string; tag_id: string }[]
  const byLesson: Record<string, string[]> = {}
  for (const row of rows) (byLesson[row.lesson_id] ??= []).push(row.tag_id)
  return { accounts, list, by_lesson: byLesson }
}

/** One lesson's tag ids, in the journal's order. */
function tagIdsOf(db: Db, lessonId: string): string[] {
  return (db
    .prepare(`SELECT lt.tag_id FROM lesson_tags lt JOIN tags t ON t.id = lt.tag_id JOIN accounts a ON a.id = t.account_id
               WHERE lt.lesson_id = ? ORDER BY ${TAG_ORDER}`)
    .all(lessonId) as { tag_id: string }[]).map((row) => row.tag_id)
}

/**
 * **Replace a live lesson's tags with this set**, in one transaction (nested inside a lesson's create or edit, it is
 * that transaction's). A tag that stays keeps the time it was added. Refused, with nothing written: an id that is no tag
 * of the journal, and — unless the lesson already carries it — an archived tag or a tag of an archived account: either
 * may be taken off a lesson and never put on one (the menu offers neither). Null when there is no such live lesson.
 */
export function setLessonTags(db: Db, lessonId: string, tagIds: readonly string[], at: string): string[] | null {
  return db.transaction((): string[] | null => {
    if (getLesson(db, lessonId) === null) return null
    const wanted = new Set(tagIds)
    const had = new Set(tagIdsOf(db, lessonId))
    const read = db.prepare('SELECT t.name, t.archived_at, a.archived_at AS account_archived_at FROM tags t JOIN accounts a ON a.id = t.account_id WHERE t.id = ?')
    for (const id of wanted) {
      const tag = read.get(id) as { name: string; archived_at: string | null; account_archived_at: string | null } | undefined
      if (tag === undefined) throw new TagRefused('That tag is not one of the journal’s')
      if (had.has(id)) continue
      if (tag.archived_at !== null) throw new TagRefused(`The tag ${tag.name} is archived: restore it in Settings to put it on a lesson`)
      if (tag.account_archived_at !== null) throw new TagRefused(`The tag ${tag.name} is of an archived account: restore the account to put it on a lesson`)
    }
    const remove = db.prepare('DELETE FROM lesson_tags WHERE lesson_id = ? AND tag_id = ?')
    for (const id of had) if (!wanted.has(id)) remove.run(lessonId, id)
    const add = db.prepare('INSERT INTO lesson_tags (lesson_id, tag_id, added_at) VALUES (?, ?, ?)')
    for (const id of wanted) if (!had.has(id)) add.run(lessonId, id, at)
    return tagIdsOf(db, lessonId)
  })()
}

/** Every lesson's tag as a backup holds it — a deleted lesson's too (kept, as it is), ordered so two backups are byte-equal. */
export function listAllLessonTags(db: Db): LessonTag[] {
  return db.prepare('SELECT lesson_id, tag_id, added_at FROM lesson_tags ORDER BY lesson_id, tag_id').all().map((row) => LessonTagSchema.parse(row))
}

/** A lesson's tag as it is, by a restore — after its lesson and its tag. Through the schema first. */
export function putBackLessonTag(db: Db, row: LessonTag): void {
  db.prepare('INSERT INTO lesson_tags (lesson_id, tag_id, added_at) VALUES (@lesson_id, @tag_id, @added_at)').run(LessonTagSchema.parse(row))
}

/**
 * **A link the restore's wipe took, put back where both ends are in again** (a file from before 0059, which leaves the
 * library standing): written only while its lesson is still there — an account's own lesson went with its account —
 * and the file brought its tag back. Never a failure: a link with a missing end is the journal the file describes.
 */
export function relinkLessonTag(db: Db, row: LessonTag): void {
  const link = LessonTagSchema.parse(row)
  db.prepare(
    `INSERT INTO lesson_tags (lesson_id, tag_id, added_at) SELECT @lesson_id, @tag_id, @added_at
      WHERE EXISTS (SELECT 1 FROM lessons WHERE id = @lesson_id) AND EXISTS (SELECT 1 FROM tags WHERE id = @tag_id)`,
  ).run(link)
}
