import type { Backup } from '../../shared/schemas/backup.ts'
import type { LessonTag } from '../../shared/schemas/lesson-tag.ts'
import type { Db } from '../db/connection.ts'
import { putBackImpression } from '../repository/lesson-impressions.ts'
import { clearLessons, listLessonCardLinks, putBackLesson, relinkLesson } from '../repository/lessons.ts'
import { lessonTagLinksOf, putBackLessonTagRows } from './restore-lesson-tags.ts'

/**
 * What the accounts' wipe takes from a library it leaves standing: each lesson's card (SET NULL) and, since 0082, each
 * lesson's tags (CASCADE with the tags) — as the journal held them before the restore.
 */
export interface LessonLinks {
  readonly cards: readonly { readonly id: string; readonly card: string }[]
  readonly tags: readonly LessonTag[]
}

/** Read before the restore's transaction, as the clock's measurements are (D-351): after the wipe there is nothing to ask. */
export function lessonLinksOf(db: Db): LessonLinks {
  return { cards: listLessonCardLinks(db), tags: lessonTagLinksOf(db) }
}

/**
 * **His lesson library, put back by a restore** (0059, MENTOR-1A, D-916, D-917) — inside the restore's one transaction,
 * after the cards a lesson may have been promoted from. The journal's, not an account's, so the accounts' delete did not
 * take it: a file that holds the key replaces it whole — the clear takes every impression with it (CASCADE), and the
 * file's own come back after their lessons. A file from before 0059 leaves the library standing (WAIT-1's rule), and
 * **puts back each lesson's card link** the accounts' wipe SET NULL, where the file brings that card back — a card it
 * does not hold stays unlinked, for that card is gone (`data-integrity-reviewer`'s MODERATE; scope-warden reinstated it).
 * His tags on the lessons follow the same two cases (`restore-lesson-tags.ts`, 0082).
 */
export function putBackLessons(db: Db, journal: Backup, links: LessonLinks): void {
  if (journal.lessons === undefined) {
    const cards = new Set(journal.cards.map((card) => card.id))
    for (const link of links.cards) if (cards.has(link.card)) relinkLesson(db, link.id, link.card)
    putBackLessonTagRows(db, journal, links.tags)
    return
  }
  clearLessons(db)
  for (const lesson of journal.lessons) putBackLesson(db, lesson)
  for (const row of journal.lesson_impressions ?? []) putBackImpression(db, row)
  putBackLessonTagRows(db, journal, links.tags)
}
