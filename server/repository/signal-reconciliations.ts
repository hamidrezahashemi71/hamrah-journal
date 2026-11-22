import { SignalReconciliationSchema, type SignalReconciliation } from '../../shared/schemas/edge-health.ts'
import type { Db } from '../db/connection.ts'
import { visible } from './card-visibility.ts'

/**
 * **Each taken shadow signal, its backtest beside his trade** (migration 0056, SIG-C item 2, D-887).
 *
 * - **Insert-only, once per signal and once per trade** — one trade ↔ one signal (the owner's ruling R2); nothing here
 *   updates or deletes a row (`shadow-only.test.ts`); the account's, the signal's or the trade's delete takes it by cascade.
 * - A soft-deleted trade keeps its row (it can be restored whole, 14e); the reads leave it out while it is in the bin.
 */
const COLUMNS = 'signal_id, account_id, trade_card_id, price_scale, bt_outcome, bt_fill_time, bt_fill_scaled, bt_exit_time, bt_exit_scaled, real_fill_time, real_fill_scaled, real_exit_time, real_exit_scaled, volume_lots_hundredths, real_r_hundredths, bt_r_hundredths, gap_r_hundredths, real_net_minor, bt_net_minor, gap_minor, reconciled_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')
const QUALIFIED = COLUMNS.split(', ').map((column) => `r.${column}`).join(', ')

const rowOf = (row: unknown): SignalReconciliation => SignalReconciliationSchema.parse(row)

/** A reconciliation, kept unless its signal or its trade already has one. True when it was new. */
export function addReconciliation(db: Db, reconciliation: SignalReconciliation): boolean {
  return db.prepare(`INSERT INTO signal_reconciliations (${COLUMNS}) VALUES (${VALUES}) ON CONFLICT DO NOTHING`).run(SignalReconciliationSchema.parse(reconciliation)).changes === 1
}

/** The signals and the trades of an account already reconciled — never matched again. */
export function reconciledOf(db: Db, accountId: string): { readonly signals: ReadonlySet<string>; readonly trades: ReadonlySet<string> } {
  const rows = db.prepare('SELECT signal_id, trade_card_id FROM signal_reconciliations WHERE account_id = ?').all(accountId) as { signal_id: string; trade_card_id: string }[]
  return { signals: new Set(rows.map((row) => row.signal_id)), trades: new Set(rows.map((row) => row.trade_card_id)) }
}

/** The reconciliations of one symbol's signals of broker days `[from, to]`, their trade not in the bin, in signal order. */
export function listReconciliationsOfDays(db: Db, accountId: string, symbol: string, from: string, to: string): SignalReconciliation[] {
  const rows: unknown[] = db.prepare(`
    SELECT ${QUALIFIED} FROM signal_reconciliations r
    JOIN signals s ON s.id = r.signal_id
    JOIN cards c ON c.id = r.trade_card_id
    WHERE r.account_id = ? AND s.symbol = ? AND s.broker_day BETWEEN ? AND ? AND ${visible('live', 'c')}
    ORDER BY s.signal_time`).all(accountId, symbol, from, to)
  return rows.map(rowOf)
}

/** The reconciliations of these trades, by trade — the #trade's own line (its trade not in the bin). */
export function reconciliationsOfTrades(db: Db, cardIds: readonly string[]): ReadonlyMap<string, SignalReconciliation> {
  if (cardIds.length === 0) return new Map()
  const rows: unknown[] = db.prepare(`
    SELECT ${QUALIFIED} FROM signal_reconciliations r JOIN cards c ON c.id = r.trade_card_id
    WHERE ${visible('live', 'c')} AND r.trade_card_id IN (${cardIds.map(() => '?').join(', ')})`).all(...cardIds)
  return new Map(rows.map(rowOf).map((row) => [row.trade_card_id, row]))
}

/** These signals' reconciled trades, signal → trade card (SIG-HIST-1, D-1074): the weekly pass's bar-exact match, first. */
export function reconciledTradesOf(db: Db, signalIds: readonly string[]): ReadonlyMap<string, string> {
  if (signalIds.length === 0) return new Map()
  const rows = db.prepare(`SELECT signal_id, trade_card_id FROM signal_reconciliations WHERE signal_id IN (${signalIds.map(() => '?').join(', ')})`).all(...signalIds) as { signal_id: string; trade_card_id: string }[]
  return new Map(rows.map((row) => [row.signal_id, row.trade_card_id]))
}

/** Every reconciliation as a backup holds it, in the order written. */
export function listAllReconciliations(db: Db): SignalReconciliation[] {
  return db.prepare(`SELECT ${COLUMNS} FROM signal_reconciliations ORDER BY rowid`).all().map(rowOf)
}

/** A row as it was, by a restore — a plain insert: the backup's pre-flight has already refused a duplicate. */
export function putBackReconciliation(db: Db, reconciliation: SignalReconciliation): void {
  db.prepare(`INSERT INTO signal_reconciliations (${COLUMNS}) VALUES (${VALUES})`).run(SignalReconciliationSchema.parse(reconciliation))
}
