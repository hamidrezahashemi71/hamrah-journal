import { DayContextSchema, type DayContext, type DayContextSource } from '../../shared/schemas/day-context.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The day's context: every call he made** (migration 0033, CTX-1, D-559).
 *
 * - **Append-only.** A change is a second row; nothing here updates or deletes one. The latest of a day — `set_at`,
 *   then the order they were written in (`rowid`, never the random id) — is the day's context, and the earlier ones
 *   are what a fill made before the change is judged against.
 * - **Ids and instants arrive as arguments** — the http edge makes them — and every row passes its schema both ways.
 * - **Every new call names its source** (0075, UX-10B, D-1019) **and its symbol** (0095, DAY-SYMBOLS-1, D-1216); only a
 *   row a restore puts back may have neither — a restore runs no resolver (D-1217).
 *
 * The account's delete takes its calls by cascade, and its confirmation counts them (rule 6).
 */
const COLUMNS = 'id, account_id, day, context, set_at, note, source, measured_at, symbol'
const IN_ORDER = "ORDER BY unixepoch(set_at, 'subsec'), rowid"

const rowOf = (row: unknown): DayContext => DayContextSchema.parse(row)

/** One day's calls, in the order they were made. */
export function listDayContexts(db: Db, accountId: string, day: string): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts WHERE account_id = ? AND day = ? ${IN_ORDER}`).all(accountId, day)
  return rows.map(rowOf)
}

/**
 * **One day's calls as the day's reference reads them** (UX-10B, D-1019): an adopted re-check left out. `IS NOT`, because
 * `<>` is NULL on a call from before 0075 and would leave out every one of them. `referenceCalls` is the same rule in code.
 */
export function listReferenceDayContexts(db: Db, accountId: string, day: string): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts WHERE account_id = ? AND day = ? AND source IS NOT 'RECHECK' ${IN_ORDER}`).all(accountId, day)
  return rows.map(rowOf)
}

/** The calls of every day in `[from, to]`, in the order they were made — what v2 reads trades against. */
export function listDayContextsBetween(db: Db, accountId: string, from: string, to: string): DayContext[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_contexts WHERE account_id = ? AND day BETWEEN ? AND ? ORDER BY day, unixepoch(set_at, 'subsec'), rowid`).all(accountId, from, to)
  return rows.map(rowOf)
}

/** A call as it is first written: its source and its symbol always, and a measured moment only on a re-check. */
export type NewDayContext = Omit<DayContext, 'source' | 'measured_at' | 'symbol'> & { readonly symbol: string } & (
  | { readonly source: Exclude<DayContextSource, 'RECHECK'>; readonly measured_at?: null }
  | { readonly source: 'RECHECK'; readonly measured_at: string }
)

function insert(db: Db, row: DayContext): void {
  db.prepare(`INSERT INTO day_contexts (${COLUMNS}) VALUES (@id, @account_id, @day, @context, @set_at, @note, @source, @measured_at, @symbol)`).run(row)
}

/** A new call. Through the schema first; one with no source or no symbol is refused, whatever a caller's types said. */
export function addDayContext(db: Db, call: NewDayContext): DayContext {
  const row = DayContextSchema.parse(call)
  if (row.source === null) throw new Error('a new day-context call must name its source')
  if (row.symbol === null) throw new Error('a new day-context call must name its symbol')
  insert(db, row)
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

/**
 * A row as it was, by a restore — a call from before 0075 keeps its empty source, and one from before 0095 its empty
 * symbol: the schema's default makes the named parameter present, null (D-1217).
 */
export function putBackDayContext(db: Db, call: DayContext): void {
  insert(db, DayContextSchema.parse(call))
}
