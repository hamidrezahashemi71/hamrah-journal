import { LessonImpressionSchema, type LessonImpression } from '../../shared/schemas/lesson.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from '../../shared/schemas/primitives.ts'
import { TipResponseSchema, type TipResponse } from '../../shared/tips/wire.ts'
import type { Db } from '../db/connection.ts'

/**
 * `lesson_impressions` (migration 0059, MENTOR-1A, D-916) — the log of each time a lesson was shown and what he answered.
 * MENTOR-1B writes it (`server/tips/`): one row per shown tip, and a response once. **Append-only in the schema**: 0059's
 * trigger refuses every UPDATE but an unanswered row taking its response once, and a row leaves only with its lesson or
 * its account. `answerImpression` asks for exactly that update, so the trigger is the backstop, never the path.
 */
const COLUMNS = ['id', 'lesson_id', 'account_id', 'broker_day', 'slot', 'trigger_code', 'shown_at', 'response', 'responded_at'] as const
const SELECT = COLUMNS.join(', ')

const fromRow = (raw: unknown): LessonImpression => LessonImpressionSchema.parse(raw)

export function listAllImpressions(db: Db): LessonImpression[] {
  return db.prepare(`SELECT ${SELECT} FROM lesson_impressions ORDER BY rowid`).all().map(fromRow)
}

/** The one INSERT — a tip shown now, or a backup's row put back; both judged by the schema first. */
export function insertImpression(db: Db, impression: LessonImpression): void {
  db.prepare(`INSERT INTO lesson_impressions (${SELECT}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(LessonImpressionSchema.parse(impression))
}

/** A restore's name for the same INSERT (MENTOR-1A's caller). */
export const putBackImpression = insertImpression

/** One account's broker day, in the order shown. */
export function listImpressionsOfDay(db: Db, accountId: string, day: string): LessonImpression[] {
  return db
    .prepare(`SELECT ${SELECT} FROM lesson_impressions WHERE account_id = ? AND broker_day = ? ORDER BY unixepoch(shown_at, 'subsec'), rowid`)
    .all(IdSchema.parse(accountId), LocalDaySchema.parse(day))
    .map(fromRow)
}

export function getImpression(db: Db, id: string): LessonImpression | null {
  const raw = db.prepare(`SELECT ${SELECT} FROM lesson_impressions WHERE id = ?`).get(IdSchema.parse(id))
  return raw === undefined ? null : fromRow(raw)
}

/**
 * **His one-press answer, once** — like (USEFUL) or dislike (NOT_NOW). An impression already answered keeps its first
 * answer (`ALREADY`); one that is not there is `NOT_FOUND`. The `response IS NULL` in the UPDATE makes the read and the
 * write one question, so two presses racing cannot both land.
 */
export function answerImpression(db: Db, id: string, response: TipResponse, at: string): 'ANSWERED' | 'ALREADY' | 'NOT_FOUND' {
  const changed = db
    .prepare('UPDATE lesson_impressions SET response = ?, responded_at = ? WHERE id = ? AND response IS NULL')
    .run(TipResponseSchema.parse(response), IsoInstantSchema.parse(at), IdSchema.parse(id)).changes
  if (changed === 1) return 'ANSWERED'
  return getImpression(db, id) === null ? 'NOT_FOUND' : 'ALREADY'
}

/**
 * The journal's showings seen from `fromDay` on — every account, as the library is the journal's; a showing's day is the
 * later of its `broker_day` and the date it was shown (`seenDay`), so a reviewed day's tip counts in the week it was seen.
 */
export function impressionCountsSince(db: Db, fromDay: string): { readonly shown: number; readonly useful: number; readonly not_now: number } {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS shown, COALESCE(SUM(response = 'USEFUL'), 0) AS useful, COALESCE(SUM(response = 'NOT_NOW'), 0) AS not_now
         FROM lesson_impressions WHERE max(broker_day, substr(shown_at, 1, 10)) >= ?`,
    )
    .get(LocalDaySchema.parse(fromDay)) as { shown: number; useful: number; not_now: number }
  return { shown: row.shown, useful: row.useful, not_now: row.not_now }
}

/** Each lesson's showings and «به‌دردبخور» answers, ever — a lesson never shown is absent. */
export function impressionCountsByLesson(db: Db): Record<string, { readonly shown: number; readonly useful: number }> {
  const rows = db
    .prepare(`SELECT lesson_id, COUNT(*) AS shown, COALESCE(SUM(response = 'USEFUL'), 0) AS useful FROM lesson_impressions GROUP BY lesson_id`)
    .all() as { lesson_id: string; shown: number; useful: number }[]
  return Object.fromEntries(rows.map((row) => [row.lesson_id, { shown: row.shown, useful: row.useful }]))
}
