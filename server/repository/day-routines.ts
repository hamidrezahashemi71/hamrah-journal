import { DayRoutineRowSchema, type DayRoutineRow, type SkippableStep, type Strength } from '../../shared/schemas/day-routine.ts'
import type { Db } from '../db/connection.ts'

/**
 * **All SQL for `day_routines`** (migration 0062, SMB7-C, S2) — the day's one routine fact, one row per account and broker
 * day. Each column is written once and never again: the three writes below each change a row only where their column
 * is still NULL, and answer whether they did — so a second press, a retry or a re-run changes nothing and says so. The
 * first write of a day creates its row. Nothing here deletes: the account's cascade takes the rows, and a destroyed
 * No-Trade note lets go of its link by `ON DELETE SET NULL`.
 *
 * The rules of WHEN each may be written are `server/domain/routine/rules.ts`'s, applied in one transaction by
 * `server/routine/write.ts`; the instants arrive as arguments — this layer has no clock. `skipped_steps` is JSON in the
 * table and an array everywhere above this file.
 */
const COLUMNS = ['account_id', 'broker_day', 'prep_confirmed_at', 'strength', 'no_trade_card_id', 'finished_at', 'skipped_steps'] as const
const SELECTED = COLUMNS.join(', ')

function rowOf(row: unknown): DayRoutineRow {
  const read = row as Record<string, unknown>
  const steps = read.skipped_steps
  return DayRoutineRowSchema.parse({ ...read, skipped_steps: typeof steps === 'string' ? (JSON.parse(steps) as unknown) : steps })
}

const toTable = (row: DayRoutineRow): Record<string, unknown> => ({ ...row, skipped_steps: row.skipped_steps === null ? null : JSON.stringify(row.skipped_steps) })

export function getDayRoutine(db: Db, accountId: string, brokerDay: string): DayRoutineRow | null {
  const row: unknown = db.prepare(`SELECT ${SELECTED} FROM day_routines WHERE account_id = ? AND broker_day = ?`).get(accountId, brokerDay)
  return row === undefined ? null : rowOf(row)
}

/** His «تأیید پرپ» — the row created if the day has none; true when it was written now, false when it already was. */
export function confirmPrepOnce(db: Db, accountId: string, brokerDay: string, at: string): boolean {
  return db.prepare(
    `INSERT INTO day_routines (account_id, broker_day, prep_confirmed_at) VALUES (?, ?, ?)
     ON CONFLICT (account_id, broker_day) DO UPDATE SET prep_confirmed_at = excluded.prep_confirmed_at
      WHERE day_routines.prep_confirmed_at IS NULL`,
  ).run(accountId, brokerDay, at).changes === 1
}

/** The No-Trade note's link — once; call inside the transaction that wrote the note. */
export function linkNoTradeOnce(db: Db, accountId: string, brokerDay: string, cardId: string): boolean {
  return db.prepare(
    `INSERT INTO day_routines (account_id, broker_day, no_trade_card_id) VALUES (?, ?, ?)
     ON CONFLICT (account_id, broker_day) DO UPDATE SET no_trade_card_id = excluded.no_trade_card_id
      WHERE day_routines.no_trade_card_id IS NULL`,
  ).run(accountId, brokerDay, cardId).changes === 1
}

/** The finish — once, and only on a day holding its No-Trade line: the table's row is the last word on both. */
export function finishOnce(db: Db, accountId: string, brokerDay: string, at: string, skipped: readonly SkippableStep[], strength: Strength | null): boolean {
  return db.prepare(
    `UPDATE day_routines SET finished_at = ?, skipped_steps = ?, strength = ?
      WHERE account_id = ? AND broker_day = ? AND finished_at IS NULL AND no_trade_card_id IS NOT NULL`,
  ).run(at, JSON.stringify(skipped), strength, accountId, brokerDay).changes === 1
}

/** The days of a range whose routine finished — what the challenge counts a day without a trade by (S7). */
export function listFinishedRoutineDays(db: Db, accountId: string, from: string, to: string): string[] {
  const rows = db
    .prepare('SELECT broker_day FROM day_routines WHERE account_id = ? AND broker_day BETWEEN ? AND ? AND finished_at IS NOT NULL ORDER BY broker_day')
    .all(accountId, from, to) as { broker_day: string }[]
  return rows.map((row) => row.broker_day)
}

/** Every row as a backup holds it — ordered so two backups of one journal are byte-equal. */
export function listAllDayRoutines(db: Db): DayRoutineRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${SELECTED} FROM day_routines ORDER BY account_id, broker_day`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackDayRoutine(db: Db, row: DayRoutineRow): void {
  db.prepare(`INSERT INTO day_routines (${SELECTED}) VALUES (${COLUMNS.map((column) => `@${column}`).join(', ')})`).run(toTable(DayRoutineRowSchema.parse(row)))
}
