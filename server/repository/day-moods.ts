import { DayMoodSchema, type DayMood } from '../../shared/schemas/day-mood.ts'
import type { Db } from '../db/connection.ts'

/**
 * **«حال و هوا»: every mood he set** (migration 0038, FIELD-1F, D-612).
 *
 * - **Append-only**, as the day's context is (D-559): a change is a new row; nothing here updates or deletes one. The
 *   latest of a day — `at`, then the order written (`rowid`) — is the day's mood now.
 * - **Ids and instants arrive as arguments** — the http edge makes them — and every row passes its schema both ways.
 *
 * The account's delete takes its moods by cascade, and its confirmation counts them (rule 6).
 */
const COLUMNS = 'id, account_id, broker_day, at, mood, note'
const IN_ORDER = "ORDER BY unixepoch(at, 'subsec'), rowid"

const rowOf = (row: unknown): DayMood => DayMoodSchema.parse(row)

/** One day's moods, in the order he set them. */
export function listDayMoods(db: Db, accountId: string, day: string): DayMood[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_moods WHERE account_id = ? AND broker_day = ? ${IN_ORDER}`).all(accountId, day)
  return rows.map(rowOf)
}

/** The moods of several broker days, in the order set — a trade's stamps read the two days a tab of his spans (GREEN-1). */
export function listDayMoodsIn(db: Db, accountId: string, days: readonly string[]): DayMood[] {
  if (days.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM day_moods WHERE account_id = ? AND broker_day IN (${days.map(() => '?').join(', ')}) ${IN_ORDER}`)
    .all(accountId, ...days)
  return rows.map(rowOf)
}

/** Every mood of one account, in the order set — the export's «حالت الان؟» after a close filed on any day (HOUG-1). */
export function listDayMoodsOf(db: Db, accountId: string): DayMood[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_moods WHERE account_id = ? ${IN_ORDER}`).all(accountId)
  return rows.map(rowOf)
}

/** A new mood. Through the schema first. */
export function addDayMood(db: Db, mood: DayMood): DayMood {
  const row = DayMoodSchema.parse(mood)
  db.prepare(`INSERT INTO day_moods (${COLUMNS}) VALUES (@id, @account_id, @broker_day, @at, @mood, @note)`).run(row)
  return row
}

/** Every mood as a backup holds it — in the order written, so two backups of one journal are byte-equal. */
export function listAllDayMoods(db: Db): DayMood[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_moods ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore. */
export function putBackDayMood(db: Db, mood: DayMood): void {
  addDayMood(db, mood)
}
