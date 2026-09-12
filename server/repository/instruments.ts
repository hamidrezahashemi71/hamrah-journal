import { InstrumentSchema, type Instrument } from '../../shared/schemas/instrument.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `instruments`. Rows are parsed on the way out for D-019's reason: that is what
 * replaces an ORM's column safety, and it matters more here than almost anywhere else — a
 * `value_per_unit_minor` that came back `undefined` because a column was renamed would not fail,
 * it would size every position by `NaN`.
 *
 * **Read-only today.** The editing dialog (`PHASE2_PLAN_CARD_SPEC.md` §15) is a separate feature
 * with its own session; `scope-warden` ruled it out of 11b. What the table needs first is to
 * exist and to be readable, which is what the risk form depends on.
 */

const COLUMNS =
  'symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at'

/** Every instrument, alphabetically — one row today, and the order is what a picker would use. */
export function listInstruments(db: Db): Instrument[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM instruments ORDER BY symbol`).all()
  return rows.map((row) => InstrumentSchema.parse(row))
}

export function getInstrument(db: Db, symbol: string): Instrument | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM instruments WHERE symbol = ?`).get(symbol)
  return row === undefined ? null : InstrumentSchema.parse(row)
}
