import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from '../db/connection.ts'
import { putBackLessons, type LessonLinks } from './restore-lessons.ts'
import { putBackSessionNotes } from './restore-session-notes.ts'

export { lessonLinksOf } from './restore-lessons.ts'

/**
 * **The journal's own lists that hang off no account, put back after the cards** — his session notes (0039) and his
 * lesson library (0059, whose lessons may name a card; `links` are what the journal held before the wipe) — one call in
 * `restore.ts`, a file at its length ceiling.
 */
export function putBackJournalLists(db: Db, journal: Backup, links: LessonLinks): void {
  putBackSessionNotes(db, journal)
  putBackLessons(db, journal, links)
}
