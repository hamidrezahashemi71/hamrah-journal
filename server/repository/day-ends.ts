import { DayEndSchema, type DayEnd } from '../../shared/schemas/day-end.ts'
import type { Db } from '../db/connection.ts'

/**
 * **«پایان روز»: the days he ended** (migration 0043, GREEN-3 D, D-683) — one per account and broker day.
 *
 * - **Written plain**: the UNIQUE on `(account_id, broker_day)` refuses a second end of one day loudly, never
 *   `OR REPLACE`; the route answers the one already there.
 * - **No route takes it back** (PAUSE-1 Q1 = B, D-1123 amending D-683: the stop is final for the day); `deleteDayEnd`, by its
 *   day, is the tests' way to set a scene, and no route calls it.
 * - Ids and instants arrive as arguments; every row passes its schema both ways.
 *
 * The account's delete takes them by cascade, and its confirmation counts them (rule 6).
 */
const COLUMNS = 'id, account_id, broker_day, ended_at, ended_by, end_note'

const rowOf = (row: unknown): DayEnd => DayEndSchema.parse(row)

export function getDayEnd(db: Db, accountId: string, day: string): DayEnd | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM day_ends WHERE account_id = ? AND broker_day = ?`).get(accountId, day)
  return row === undefined ? null : rowOf(row)
}

export function addDayEnd(db: Db, end: DayEnd): DayEnd {
  const row = DayEndSchema.parse(end)
  db.prepare(`INSERT INTO day_ends (${COLUMNS}) VALUES (@id, @account_id, @broker_day, @ended_at, @ended_by, @end_note)`).run(row)
  return row
}

/** Whether a row was there to take back. */
export function deleteDayEnd(db: Db, accountId: string, day: string): boolean {
  return db.prepare('DELETE FROM day_ends WHERE account_id = ? AND broker_day = ?').run(accountId, day).changes === 1
}

/** Every ended day as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllDayEnds(db: Db): DayEnd[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_ends ORDER BY account_id, broker_day`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore. */
export function putBackDayEnd(db: Db, end: DayEnd): void {
  addDayEnd(db, end)
}
