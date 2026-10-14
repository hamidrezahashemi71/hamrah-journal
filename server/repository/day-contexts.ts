import { DayContextSchema, type DayContext } from '../../shared/schemas/day-context.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The day's context: every call he made** (migration 0033, CTX-1, D-559).
 *
 * - **Append-only.** A change is a second row; nothing here updates or deletes one. The latest of a day — `set_at`,
 *   then the order they were written in (`rowid`, never the random id) — is the day's context, and the earlier ones
 *   are what a fill made before the change is judged against.
 * - **Ids and instants arrive as arguments** — the http edge makes them — and every row passes its schema both ways.
 *
 * The account's delete takes its calls by cascade, and its confirmation counts them (rule 6).
 */
const COLUMNS = 'id, account_id, day, context, set_at, note'
const IN_ORDER = "ORDER BY unixepoch(set_at, 'subsec'), rowid"

const rowOf = (row: unknown): DayContext => DayContextSchema.parse(row)

/** One day's calls, in the order they were made. */
export function listDayContexts(db: Db, accountId: string, day: string): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts WHERE account_id = ? AND day = ? ${IN_ORDER}`).all(accountId, day)
  return rows.map(rowOf)
}

/** The calls of every day in `[from, to]`, in the order they were made — what v2 reads trades against. */
export function listDayContextsBetween(db: Db, accountId: string, from: string, to: string): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts WHERE account_id = ? AND day BETWEEN ? AND ? ORDER BY day, unixepoch(set_at, 'subsec'), rowid`).all(accountId, from, to)
  return rows.map(rowOf)
}

/** A new call. Through the schema first. */
export function addDayContext(db: Db, call: DayContext): DayContext {
  const row = DayContextSchema.parse(call)
  db.prepare(`INSERT INTO day_contexts (${COLUMNS}) VALUES (@id, @account_id, @day, @context, @set_at, @note)`).run(row)
  return row
}

export function countDayContexts(db: Db, accountId: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM day_contexts WHERE account_id = ?').get(accountId) as { n: number }).n
}

/**
 * Every call as a backup holds it — in the order they were written, so a restore keeps which of two calls of one
 * instant is the later. Still one order for one journal, so two backups are byte-equal.
 */
export function listAllDayContexts(db: Db): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore. */
export function putBackDayContext(db: Db, call: DayContext): void {
  addDayContext(db, call)
}
