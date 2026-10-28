import { PriceAlertSchema, type PriceAlert, type PriceAlertApproach } from '../../shared/schemas/price-alert.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `price_alerts` (migration 0032, 5L-D part B). **Every change of state names the state it may leave**, in
 * its `WHERE`: an alert fires only while armed, so a tick that repeats — or two ticks that overlap a re-arm — never
 * fires one twice. Instants and broker days arrive as arguments: this layer has no clock.
 */

const COLUMNS =
  'id, account_id, symbol, price_scaled, price_scale, direction, approach, note, card_id, multi_day, state, armed_count, armed_broker_day, fired_at, fired_quote_scaled, created_at'
const VALUES = COLUMNS.split(', ').map((column) => `@${column}`).join(', ')
const fromRow = (row: unknown): PriceAlert => PriceAlertSchema.parse(row)

export function createPriceAlert(db: Db, alert: PriceAlert): void {
  db.prepare(`INSERT INTO price_alerts (${COLUMNS}) VALUES (${VALUES})`).run(PriceAlertSchema.parse(alert))
}

export function getPriceAlert(db: Db, id: string): PriceAlert | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM price_alerts WHERE id = ?`).get(id)
  return row === undefined ? null : fromRow(row)
}

/** An account's alerts as the day view lists them: the armed ones first, then the newest. */
export function listPriceAlerts(db: Db, accountId: string): PriceAlert[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM price_alerts WHERE account_id = ? ORDER BY state = 'armed' DESC, unixepoch(created_at, 'subsec') DESC, id`)
    .all(accountId)
  return rows.map(fromRow)
}

/** The alerts the guard judges for the account MetaTrader is on. */
export function listArmedPriceAlerts(db: Db, accountId: string): PriceAlert[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM price_alerts WHERE account_id = ? AND state = 'armed' ORDER BY id`).all(accountId)
  return rows.map(fromRow)
}

/**
 * The account's most recently fired alert that was set from a card — «گفت‌وگو»'s ALERT gate asks whether it fired within
 * the last 10 minutes and whether that card is a #plan (AI-1A, D-799). Null when none has fired.
 */
export function latestFiredCardAlert(db: Db, accountId: string): PriceAlert | null {
  const row: unknown = db
    .prepare(`SELECT ${COLUMNS} FROM price_alerts WHERE account_id = ? AND state = 'fired' AND card_id IS NOT NULL ORDER BY unixepoch(fired_at, 'subsec') DESC, id LIMIT 1`)
    .get(accountId)
  return row === undefined ? null : fromRow(row)
}

/** Every account with an armed alert of one day — each one's own broker day says whether it has ended. */
export function accountsWithDayAlerts(db: Db): string[] {
  const rows = db.prepare(`SELECT DISTINCT account_id AS id FROM price_alerts WHERE state = 'armed' AND multi_day = 0 ORDER BY account_id`).all() as { id: string }[]
  return rows.map((row) => row.id)
}

/** An `either` alert's side, from the first quote it is judged against. Only while it is still unknown. */
export function setApproach(db: Db, id: string, approach: PriceAlertApproach): number {
  return db.prepare(`UPDATE price_alerts SET approach = ? WHERE id = ? AND state = 'armed' AND approach IS NULL`).run(approach, id).changes
}

/** «فعال شد»: the price reached the level. Only an armed alert fires. */
export function markPriceAlertFired(db: Db, id: string, at: string, quoteScaled: number): number {
  return db
    .prepare(`UPDATE price_alerts SET state = 'fired', fired_at = ?, fired_quote_scaled = ? WHERE id = ? AND state = 'armed' AND approach IS NOT NULL`)
    .run(PriceAlertSchema.shape.fired_at.parse(at), quoteScaled, id).changes
}

/** The broker day it was armed on has ended, and it is not «چندروزه». */
export function expireDayAlerts(db: Db, accountId: string, brokerDay: string): number {
  return db
    .prepare(`UPDATE price_alerts SET state = 'expired' WHERE account_id = ? AND state = 'armed' AND multi_day = 0 AND armed_broker_day < ?`)
    .run(accountId, brokerDay).changes
}

/**
 * «منقضی کردن» (FIELD-1A item 3, D-575): he ends an armed alert himself. The state a day alert reaches at its broker
 * day's end, so it is judged no more, kept in the list, and can be armed again on purpose. **Only an armed alert**:
 * a fired one has its facts, which the CHECK keeps to the fired state — and `markPriceAlertFired` asks the same
 * `state = 'armed'`, so of an expiry and a firing in the same instant exactly one takes the row.
 */
export function expirePriceAlert(db: Db, accountId: string, id: string): number {
  return db.prepare(`UPDATE price_alerts SET state = 'expired' WHERE id = ? AND account_id = ? AND state = 'armed'`).run(id, accountId).changes
}

/**
 * Armed again, from today: the next firing is a new step. An `either` alert learns its side again from the price as
 * it is now; a one-sided alert keeps its own. The fired facts are cleared, as the CHECK requires of an armed alert.
 */
export function rearmPriceAlert(db: Db, id: string, brokerDay: string, approach: PriceAlertApproach | null): number {
  return db
    .prepare(
      `UPDATE price_alerts
          SET state = 'armed', armed_count = armed_count + 1, armed_broker_day = @brokerDay, fired_at = NULL, fired_quote_scaled = NULL,
              approach = CASE direction WHEN 'either' THEN @approach ELSE approach END
        WHERE id = @id AND state <> 'armed'`,
    )
    .run({ id, brokerDay, approach }).changes
}

export function deletePriceAlert(db: Db, accountId: string, id: string): number {
  return db.prepare('DELETE FROM price_alerts WHERE id = ? AND account_id = ?').run(id, accountId).changes
}

/** Every alert, for a backup — ordered by its key so two backups of one journal are byte-equal. */
export function listAllPriceAlerts(db: Db): PriceAlert[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM price_alerts ORDER BY id`).all()
  return rows.map(fromRow)
}

/** An alert put back as it was, by a restore. */
export function putBackPriceAlert(db: Db, alert: PriceAlert): void {
  createPriceAlert(db, alert)
}
