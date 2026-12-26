import { ProfitLockDaySchema, PyramidLegSchema, type ProfitLockDay, type PyramidLegRow } from '../../shared/schemas/pyramid-facts.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `pyramid_legs` and `profit_lock_days` (migration 0021, 5L-B2) — what the live guard keeps of a pyramid's
 * legs and of a day the profit lock began on.
 *
 * **A leg is written once**: its primary key is the account and the position, so the guard seeing the same position
 * again — the next tick, a reconnect, a restart — writes nothing. **A lock day only moves forward**: its trigger is
 * never rewritten, its peak only rises, and its last figure is the newest. Instants arrive as arguments.
 */

const LEG_COLUMNS = 'account_id, position_id, broker_day, pyramid_id, leg_index, room_before_minor, allowed_risk_minor, risk_minor, broker_time, occurred_at, survive_state'
const LEG_VALUES = '@account_id, @position_id, @broker_day, @pyramid_id, @leg_index, @room_before_minor, @allowed_risk_minor, @risk_minor, @broker_time, @occurred_at, @survive_state'

/** True when the leg is new — false when this position already has its row. */
export function recordLeg(db: Db, leg: PyramidLegRow): boolean {
  const { changes } = db
    // `ON CONFLICT … DO NOTHING` on the one key, never `INSERT OR IGNORE`, which would also swallow a broken CHECK.
    .prepare(`INSERT INTO pyramid_legs (${LEG_COLUMNS}) VALUES (${LEG_VALUES}) ON CONFLICT (account_id, position_id) DO NOTHING`)
    .run(PyramidLegSchema.parse(leg))
  return changes === 1
}

/** The legs the guard recorded on a broker day, in the order their pyramids and legs run. */
export function listLegsOfBrokerDay(db: Db, accountId: string, brokerDay: string): PyramidLegRow[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${LEG_COLUMNS} FROM pyramid_legs WHERE account_id = ? AND broker_day = ? ORDER BY pyramid_id, leg_index, position_id`)
    .all(accountId, brokerDay)
  return rows.map((row) => PyramidLegSchema.parse(row))
}

/**
 * The legs already recorded: this broker day's, and those of the positions still open — one held across midnight. **With the
 * other half of a leg that is a two-target plan's pair** (D-1241): half 1 closes at its target first, and it is its row that
 * holds the leg's allowance — without it an add on the next day would be judged by nothing.
 */
export function listKnownLegs(db: Db, accountId: string, brokerDay: string, openPositionIds: readonly number[]): PyramidLegRow[] {
  const rows = [...listLegsOfBrokerDay(db, accountId, brokerDay), ...listLegsOfPositions(db, accountId, openPositionIds), ...listOtherHalves(db, accountId, openPositionIds)]
  return [...new Map(rows.map((row) => [row.position_id, row])).values()]
}

/** The rows of the given positions, whatever day they were recorded on — a leg held across the broker's midnight. */
export function listLegsOfPositions(db: Db, accountId: string, positionIds: readonly number[]): PyramidLegRow[] {
  if (positionIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${LEG_COLUMNS} FROM pyramid_legs WHERE account_id = ? AND position_id IN (${positionIds.map(() => '?').join(', ')}) ORDER BY position_id`)
    .all(accountId, ...positionIds)
  return rows.map((row) => PyramidLegSchema.parse(row))
}

/** The rows that share their pyramid AND their leg number with a row of the given positions: only a pair does. */
function listOtherHalves(db: Db, accountId: string, positionIds: readonly number[]): PyramidLegRow[] {
  if (positionIds.length === 0) return []
  const rows: unknown[] = db
    .prepare(`SELECT ${LEG_COLUMNS} FROM pyramid_legs WHERE account_id = ? AND (pyramid_id, leg_index) IN
       (SELECT pyramid_id, leg_index FROM pyramid_legs WHERE account_id = ? AND position_id IN (${positionIds.map(() => '?').join(', ')})) ORDER BY position_id`)
    .all(accountId, accountId, ...positionIds)
  return rows.map((row) => PyramidLegSchema.parse(row))
}

/** Every leg, for a backup — ordered by its key so two backups of one journal are byte-equal. */
export function listAllLegs(db: Db): PyramidLegRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${LEG_COLUMNS} FROM pyramid_legs ORDER BY account_id, position_id`).all()
  return rows.map((row) => PyramidLegSchema.parse(row))
}

/** A leg put back as it was, by a restore. Plain: the file was validated first, so a clash is a refusal, not a skip. */
export function putBackLeg(db: Db, leg: PyramidLegRow): void {
  db.prepare(`INSERT INTO pyramid_legs (${LEG_COLUMNS}) VALUES (${LEG_VALUES})`).run(PyramidLegSchema.parse(leg))
}

const DAY_COLUMNS = 'account_id, broker_day, trigger_day_pnl_minor, peak_day_pnl_minor, peak_broker_time, last_day_pnl_minor, last_broker_time'
const DAY_VALUES = '@account_id, @broker_day, @trigger_day_pnl_minor, @peak_day_pnl_minor, @peak_broker_time, @last_day_pnl_minor, @last_broker_time'

/**
 * **One reading of the day's P/L on a day the lock holds.** The first one makes the row, with the trigger's own figure;
 * every later one moves the last figure, and the peak when it is a new high. The trigger is never rewritten.
 */
export function seeLockDay(db: Db, seen: { account_id: string; broker_day: string; trigger_day_pnl_minor: number; day_pnl_minor: number; broker_time: string }): void {
  const peak_minor = Math.max(seen.trigger_day_pnl_minor, seen.day_pnl_minor)
  const first = ProfitLockDaySchema.parse({
    account_id: seen.account_id, broker_day: seen.broker_day, trigger_day_pnl_minor: seen.trigger_day_pnl_minor,
    peak_day_pnl_minor: peak_minor, peak_broker_time: seen.broker_time, last_day_pnl_minor: seen.day_pnl_minor, last_broker_time: seen.broker_time,
  })
  db.prepare(
    `INSERT INTO profit_lock_days (${DAY_COLUMNS}) VALUES (${DAY_VALUES})
     ON CONFLICT (account_id, broker_day) DO UPDATE SET
       peak_broker_time   = CASE WHEN excluded.last_day_pnl_minor > peak_day_pnl_minor THEN excluded.last_broker_time ELSE peak_broker_time END,
       peak_day_pnl_minor = MAX(peak_day_pnl_minor, excluded.last_day_pnl_minor),
       last_day_pnl_minor = excluded.last_day_pnl_minor,
       last_broker_time   = excluded.last_broker_time`,
  ).run(first)
}

export function getLockDay(db: Db, accountId: string, brokerDay: string): ProfitLockDay | null {
  const row: unknown = db.prepare(`SELECT ${DAY_COLUMNS} FROM profit_lock_days WHERE account_id = ? AND broker_day = ?`).get(accountId, brokerDay)
  return row === undefined ? null : ProfitLockDaySchema.parse(row)
}

/** Every lock day, for a backup — ordered by its key. */
export function listAllLockDays(db: Db): ProfitLockDay[] {
  const rows: unknown[] = db.prepare(`SELECT ${DAY_COLUMNS} FROM profit_lock_days ORDER BY account_id, broker_day`).all()
  return rows.map((row) => ProfitLockDaySchema.parse(row))
}

/** A lock day put back as it was, by a restore. */
export function putBackLockDay(db: Db, day: ProfitLockDay): void {
  db.prepare(`INSERT INTO profit_lock_days (${DAY_COLUMNS}) VALUES (${DAY_VALUES})`).run(ProfitLockDaySchema.parse(day))
}
