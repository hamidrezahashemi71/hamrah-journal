import { BrokerClockOffsetSchema, type BrokerClockOffset } from '../../shared/schemas/broker-clock-offset.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `broker_clock_offsets` (migration 0015, day 23B-3) — the history of the broker's measured clock.
 *
 * Written on every read that measured it (owner's ruling, 2026-10-08), so before 2026-10-25 the journal holds the
 * +03:00 its past deals were stamped under. **One row per account, broker day and offset**: a repeat is ignored, the
 * first `measured_at` stands, and a day the clock changes on holds both offsets. A measurement is a fact about the
 * broker, not an entry: it writes no card, and nothing here moves a card's day or time (owner's ruling: written cards
 * are never re-dated).
 *
 * `measured_at` arrives as an argument — this layer has no clock.
 */

const COLUMNS = 'account_id, login, broker_day, offset_minutes, measured_at, noticed_at'

export type NewMeasurement = Omit<BrokerClockOffset, 'noticed_at'>

/** True when the measurement is new — false when this account already holds this offset on this broker day. */
export function recordOffset(db: Db, measurement: NewMeasurement): boolean {
  const { changes } = db
    .prepare(
      // `ON CONFLICT … DO NOTHING`, never `INSERT OR IGNORE`: OR IGNORE also skips a row that breaks a CHECK, and a
      // refusal must never be silent. Only a repeat of the key is skipped.
      `INSERT INTO broker_clock_offsets (account_id, login, broker_day, offset_minutes, measured_at)
       VALUES (@account_id, @login, @broker_day, @offset_minutes, @measured_at)
       ON CONFLICT (account_id, broker_day, offset_minutes) DO NOTHING`,
    )
    .run(BrokerClockOffsetSchema.omit({ noticed_at: true }).parse(measurement))
  return changes === 1
}

/** Every measurement of an account's broker, oldest broker day first — the history a deal's offset is chosen from. */
export function listOffsets(db: Db, accountId: string): BrokerClockOffset[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM broker_clock_offsets WHERE account_id = ? ORDER BY broker_day, unixepoch(measured_at, 'subsec'), offset_minutes`)
    .all(accountId)
  return rows.map((row) => BrokerClockOffsetSchema.parse(row))
}

/**
 * **The measurements one login's reads may be placed by** (D-380): the account's, kept only where they were taken on
 * this login. A weekend read places every row by the latest of these, so a measurement of another login's broker —
 * an account rebound since — must never stand in for this one's. Every placing route calls this one function.
 */
export function listOffsetsFor(db: Db, accountId: string, login: number): BrokerClockOffset[] {
  return listOffsets(db, accountId).filter((row) => row.login === login)
}

/** Every measurement of every account — what a backup carries (`export.ts`). */
export function listAllOffsets(db: Db): BrokerClockOffset[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM broker_clock_offsets ORDER BY account_id, broker_day, unixepoch(measured_at, 'subsec'), offset_minutes`)
    .all()
  return rows.map((row) => BrokerClockOffsetSchema.parse(row))
}

/**
 * **A measurement put back as it was** — `noticed_at` included — by a restore. Restore inserts the backup's, then keeps
 * the journal's own (`restore.ts`); on one key the first row stands (its `measured_at`, the earlier), except that a
 * dismissed notice stays dismissed — a restore never shows him the clock-change notice twice (`data-integrity-reviewer`).
 */
export function putBackOffset(db: Db, row: BrokerClockOffset): void {
  db.prepare(
    `INSERT INTO broker_clock_offsets (${COLUMNS})
     VALUES (@account_id, @login, @broker_day, @offset_minutes, @measured_at, @noticed_at)
     ON CONFLICT (account_id, broker_day, offset_minutes)
     DO UPDATE SET noticed_at = COALESCE(broker_clock_offsets.noticed_at, excluded.noticed_at)`,
  ).run(BrokerClockOffsetSchema.parse(row))
}

/**
 * **He has seen the notice that the broker's offset changed** (23B-4). Sets `noticed_at` once — `WHERE noticed_at IS
 * NULL`, so a second press, or a second tab, never moves the first dismissal. True when this press dismissed it.
 */
export function markNoticed(db: Db, key: { account_id: string; broker_day: string; offset_minutes: number }, at: string): boolean {
  const { changes } = db
    .prepare(
      `UPDATE broker_clock_offsets SET noticed_at = @at
        WHERE account_id = @account_id AND broker_day = @broker_day AND offset_minutes = @offset_minutes AND noticed_at IS NULL`,
    )
    .run({ ...key, at })
  return changes === 1
}
