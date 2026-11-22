import { SignalSchema, type Signal } from '../../shared/schemas/signal.ts'
import type { Db } from '../db/connection.ts'

/**
 * **The SP2L detector's shadow signals** (migration 0052, SIG-A, D-856).
 *
 * - **Append-only.** One insert, and nothing here updates or deletes a row; the account's delete takes them by cascade.
 *   `server/signals/shadow-only.test.ts` holds that no file in `server/` writes UPDATE or DELETE against the table.
 * - **Idempotent per (account, symbol, signal_time).** The pass reads the whole morning's bars every minute, so it meets
 *   each hit again and again; the second meeting writes nothing and says so.
 * - Every row passes its schema both ways.
 */
const COLUMNS = 'id, account_id, symbol, signal_time, broker_day, side, e1_scaled, sl_scaled, tp_scaled, atr_scaled, price_scale, broker_offset_minutes, context_in_force, news_blocked, status, detected_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')

const rowOf = (row: unknown): Signal => SignalSchema.parse(row)

/** A hit, kept unless this account already holds a signal of that symbol on that minute. True when it was new. */
export function addSignal(db: Db, signal: Signal): boolean {
  const row = SignalSchema.parse(signal)
  return db.prepare(`INSERT INTO signals (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT (account_id, symbol, signal_time) DO NOTHING`).run(row).changes === 1
}

/** One broker day's signals, in the order the minutes came. */
export function listSignalsOfDay(db: Db, accountId: string, brokerDay: string): Signal[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM signals WHERE account_id = ? AND broker_day = ? ORDER BY signal_time, symbol`).all(accountId, brokerDay)
  return rows.map(rowOf)
}

/** One symbol's signals of broker days `[from, to]`, in the order the minutes came — SIG-C's window. */
export function listSignalsOfDays(db: Db, accountId: string, symbol: string, from: string, to: string): Signal[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM signals WHERE account_id = ? AND symbol = ? AND broker_day BETWEEN ? AND ? ORDER BY signal_time`).all(accountId, symbol, from, to)
  return rows.map(rowOf)
}

/**
 * An account's signals of broker days `[from, before)` with no outcome row yet, in the order the minutes came — the daily
 * outcomes pass's candidates (SIG-HIST-1, D-1073; 0063's `signal_shadow_outcomes`, insert-only).
 */
export function listSignalsWithoutOutcome(db: Db, accountId: string, from: string, before: string): Signal[] {
  const columns = COLUMNS.split(', ').map((column) => `s.${column}`).join(', ')
  const rows: unknown[] = db.prepare(`SELECT ${columns} FROM signals s LEFT JOIN signal_shadow_outcomes o ON o.signal_id = s.id
    WHERE s.account_id = ? AND s.broker_day >= ? AND s.broker_day < ? AND o.signal_id IS NULL ORDER BY s.signal_time, s.symbol`).all(accountId, from, before)
  return rows.map(rowOf)
}

/** An account's signals of broker days `[from, to]`, every symbol, in the order the minutes came — «آمار»'s range (D-1076). */
export function listSignalsOfRange(db: Db, accountId: string, from: string, to: string): Signal[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM signals WHERE account_id = ? AND broker_day BETWEEN ? AND ? ORDER BY signal_time, symbol`).all(accountId, from, to)
  return rows.map(rowOf)
}

/** Every signal as a backup holds it, in the order written — one order for one journal. */
export function listAllSignals(db: Db): Signal[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM signals ORDER BY rowid`).all()
  return rows.map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackSignal(db: Db, signal: Signal): void {
  db.prepare(`INSERT INTO signals (${COLUMNS}) VALUES (${VALUES})`).run(SignalSchema.parse(signal))
}
