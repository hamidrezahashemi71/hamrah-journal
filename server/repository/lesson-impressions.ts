import { LessonImpressionSchema, type LessonImpression } from '../../shared/schemas/lesson.ts'
import type { Db } from '../db/connection.ts'

/**
 * `lesson_impressions` (migration 0059, MENTOR-1A, D-916) — the log of each time a lesson was shown and what he answered.
 * MENTOR-1B writes it; until then only a backup reads it and a restore puts it back. Append-only in the schema: 0059's
 * trigger refuses every UPDATE but an unanswered row taking its response once (`migrate-mentor1a.integration.test.ts`),
 * and a row leaves only with its lesson or its account.
 */
const COLUMNS = ['id', 'lesson_id', 'account_id', 'broker_day', 'slot', 'trigger_code', 'shown_at', 'response', 'responded_at'] as const
const SELECT = COLUMNS.join(', ')

export function listAllImpressions(db: Db): LessonImpression[] {
  return db.prepare(`SELECT ${SELECT} FROM lesson_impressions ORDER BY rowid`).all().map((raw) => LessonImpressionSchema.parse(raw))
}

export function putBackImpression(db: Db, impression: LessonImpression): void {
  db.prepare(`INSERT INTO lesson_impressions (${SELECT}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(LessonImpressionSchema.parse(impression))
}
