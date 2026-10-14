import { NewsIgnoreSchema, type NewsIgnore } from '../../shared/schemas/news-ignore.ts'
import type { Db } from '../db/connection.ts'

/** All SQL for `news_ignores` (migration 0032, 5L-D): the high-impact releases he marked «نادیده». */

const COLUMNS = 'account_id, value_id, broker_day, created_at'

/** Idempotent: marking a release twice leaves the first mark. */
export function ignoreNews(db: Db, ignore: NewsIgnore): void {
  db.prepare(`INSERT INTO news_ignores (${COLUMNS}) VALUES (@account_id, @value_id, @broker_day, @created_at) ON CONFLICT (account_id, value_id) DO NOTHING`)
    .run(NewsIgnoreSchema.parse(ignore))
}

export function unignoreNews(db: Db, accountId: string, valueId: string): number {
  return db.prepare('DELETE FROM news_ignores WHERE account_id = ? AND value_id = ?').run(accountId, valueId).changes
}

/** The releases of one account he set aside. */
export function listIgnoredNews(db: Db, accountId: string): string[] {
  const rows = db.prepare('SELECT value_id FROM news_ignores WHERE account_id = ? ORDER BY value_id').all(accountId) as { value_id: string }[]
  return rows.map((row) => row.value_id)
}

export function listAllNewsIgnores(db: Db): NewsIgnore[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM news_ignores ORDER BY account_id, value_id`).all()
  return rows.map((row) => NewsIgnoreSchema.parse(row))
}

export function putBackNewsIgnore(db: Db, ignore: NewsIgnore): void {
  db.prepare(`INSERT INTO news_ignores (${COLUMNS}) VALUES (@account_id, @value_id, @broker_day, @created_at)`).run(NewsIgnoreSchema.parse(ignore))
}
