import type { Backup } from '../../shared/schemas/backup.ts'
import type { LessonTag } from '../../shared/schemas/lesson-tag.ts'
import type { Db } from '../db/connection.ts'
import { listAllLessonTags, putBackLessonTag, relinkLessonTag } from '../repository/lesson-tags.ts'

/**
 * **His tags on his lessons across a restore** (0082, TAG-2, D-1084) — inside the restore's one transaction, after the
 * tags (`putBackTagRows`) and the lessons. The accounts' wipe takes every tag, and with them every `lesson_tags` row.
 *
 * - A file holding `lessons` replaces the library whole: its own rows come back after its lessons — none from a file of
 *   0059 to 0081, whose lessons come back untagged, as that file holds them (D-541's rule).
 * - A file from before 0059 leaves the library standing: the links read before the wipe are put back **where both ends
 *   are in again** — the lesson still there (an account's own went with it) and its tag brought back by the file — each
 *   with its own `added_at` (data-integrity-reviewer's MAJOR: a bare INSERT would abort a valid restore).
 */
export const lessonTagLinksOf = (db: Db): readonly LessonTag[] => listAllLessonTags(db)

export function putBackLessonTagRows(db: Db, journal: Backup, links: readonly LessonTag[]): void {
  if (journal.lessons === undefined) {
    for (const link of links) relinkLessonTag(db, link)
    return
  }
  for (const row of journal.lesson_tags ?? []) putBackLessonTag(db, row)
}
