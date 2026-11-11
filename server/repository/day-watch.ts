import { z } from 'zod'

import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { DayWatchRowSchema, type DayWatchRow } from '../../shared/schemas/day-watch.ts'
import { IdSchema } from '../../shared/schemas/primitives.ts'
import type { Db } from '../db/connection.ts'

/**
 * **All SQL for `day_watch`** (migration 0064, WATCH-1, D-955) — was the journal watching, one row per account and broker
 * day. Three writers, each an `INSERT … ON CONFLICT DO UPDATE` that makes the day's row on its first write (never
 * `OR IGNORE`, which would also skip a row a CHECK refuses — a refusal must never be silent):
 *
 * - `noteRead` — SIG-A's pass looked this minute with MetaTrader answering: the first read only moves earlier, the last
 *   only later, so a repeat changes nothing;
 * - `noteDetectorMinute` — the detector's read came back with the day's bars: counted **only when newer than the last
 *   minute counted**, so a restart that looks at the same minute again, or a clock that steps back, never counts one
 *   twice. It is a read too, so it moves the first and last read with it (`day_watch_detector_within_the_reads`);
 * - `countClockRead` — a read measured the broker's clock for this account on that day.
 *
 * The minute arrives as an argument — this layer has no clock — and is checked to be a whole minute of the row's own
 * day before any SQL runs. Nothing here deletes: the account's cascade takes the rows; a restore puts them back.
 */
const COLUMNS = 'account_id, broker_day, first_read_time, last_read_time, clock_reads, detector_minutes, last_detector_time'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): DayWatchRow => DayWatchRowSchema.parse(row)

/** A minute of the pass: whose, and when — its broker day is the minute's own (D-389). */
const MinuteSchema = z.strictObject({ account_id: IdSchema, time: z.number().int().positive().refine((time) => time % 60 === 0, 'expected a whole broker minute') })
type Minute = z.infer<typeof MinuteSchema>

const keyed = (minute: Minute): { account_id: string; broker_day: string; time: number } => {
  const checked = MinuteSchema.parse(minute)
  return { ...checked, broker_day: brokerDayOfUnix(checked.time) }
}

/** The pass looked this minute with MetaTrader answering. */
export function noteRead(db: Db, minute: Minute): void {
  db.prepare(
    `INSERT INTO day_watch (account_id, broker_day, first_read_time, last_read_time) VALUES (@account_id, @broker_day, @time, @time)
     ON CONFLICT (account_id, broker_day) DO UPDATE SET
       first_read_time = MIN(COALESCE(day_watch.first_read_time, excluded.first_read_time), excluded.first_read_time),
       last_read_time = MAX(COALESCE(day_watch.last_read_time, excluded.last_read_time), excluded.last_read_time)`,
  ).run(keyed(minute))
}

/** The detector read this minute and the day's bars came back. True when the minute was counted now. */
export function noteDetectorMinute(db: Db, minute: Minute): boolean {
  return db.prepare(
    `INSERT INTO day_watch (account_id, broker_day, first_read_time, last_read_time, detector_minutes, last_detector_time)
     VALUES (@account_id, @broker_day, @time, @time, 1, @time)
     ON CONFLICT (account_id, broker_day) DO UPDATE SET
       first_read_time = MIN(COALESCE(day_watch.first_read_time, excluded.first_read_time), excluded.first_read_time),
       last_read_time = MAX(COALESCE(day_watch.last_read_time, excluded.last_read_time), excluded.last_read_time),
       detector_minutes = day_watch.detector_minutes + 1,
       last_detector_time = excluded.last_detector_time
      WHERE day_watch.last_detector_time IS NULL OR day_watch.last_detector_time < excluded.last_detector_time`,
  ).run(keyed(minute)).changes === 1
}

/** A read measured the broker's clock for this account on `brokerDay` (the measurement's own day). */
export function countClockRead(db: Db, accountId: string, brokerDay: string): void {
  db.prepare(
    `INSERT INTO day_watch (account_id, broker_day, clock_reads) VALUES (?, ?, 1)
     ON CONFLICT (account_id, broker_day) DO UPDATE SET clock_reads = day_watch.clock_reads + 1`,
  ).run(IdSchema.parse(accountId), brokerDay)
}

export function getDayWatch(db: Db, accountId: string, brokerDay: string): DayWatchRow | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM day_watch WHERE account_id = ? AND broker_day = ?`).get(accountId, brokerDay)
  return row === undefined ? null : rowOf(row)
}

/** **The account's first watched day** — the first with a look by the pass; a clock reading alone does not start it. */
export function firstWatchedDay(db: Db, accountId: string): string | null {
  const row = db.prepare('SELECT MIN(broker_day) AS day FROM day_watch WHERE account_id = ? AND first_read_time IS NOT NULL').get(accountId) as { day: string | null }
  return row.day
}

/** The account's rows from `from` to `to`, both inclusive, in day order — what `pnpm research:sigc watch` counts. */
export function listDayWatches(db: Db, accountId: string, from: string, to: string): DayWatchRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_watch WHERE account_id = ? AND broker_day BETWEEN ? AND ? ORDER BY broker_day`).all(accountId, from, to)
  return rows.map(rowOf)
}

/** Every row as a backup holds it. */
export function listAllDayWatches(db: Db): DayWatchRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM day_watch ORDER BY account_id, broker_day`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackDayWatch(db: Db, row: DayWatchRow): void {
  db.prepare(`INSERT INTO day_watch (${COLUMNS}) VALUES (${VALUES})`).run(DayWatchRowSchema.parse(row))
}
