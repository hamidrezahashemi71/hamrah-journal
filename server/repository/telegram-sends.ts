import { TelegramSendSchema, type TelegramSend } from '../../shared/schemas/telegram-send.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { Db } from '../db/connection.ts'
import { getAlert } from './alert-events.ts'

/**
 * All SQL for `telegram_sends` (migration 0032, 5L-D part C). **A try is counted before it goes out**, in the row,
 * so a journal that stops mid-send never tries more than twice; every change names the state it may leave.
 */

const COLUMNS = 'alert_id, state, attempts, next_at, error, updated_at'
const fromRow = (row: unknown): TelegramSend => TelegramSendSchema.parse(row)

/** The first word on an alert's way to Telegram: due now. False when it already has a row. */
export function openTelegramSend(db: Db, alertId: string, at: string): boolean {
  return db
    .prepare(`INSERT INTO telegram_sends (${COLUMNS}) VALUES (?, 'pending', 0, ?, NULL, ?) ON CONFLICT (alert_id) DO NOTHING`)
    .run(alertId, at, at).changes === 1
}

/**
 * **A send row for every recent alert of the chosen levels that has none** — asked of the table, as the phone's pushes
 * are (`openMissingPushes`), so a process that died between storing an alert and opening its send leaves nothing
 * behind (`data-integrity-reviewer`). "Recent" is the caller's, and short: turning Telegram on never sends the day.
 */
export function openMissingTelegramSends(db: Db, levels: readonly number[], sinceUnix: number, at: string): number {
  if (levels.length === 0) return 0
  return db
    .prepare(
      `INSERT INTO telegram_sends (${COLUMNS})
       SELECT a.id, 'pending', 0, @at, NULL, @at FROM alert_events a
        WHERE a.level IN (${levels.map((level) => String(Math.trunc(level))).join(', ')}) AND unixepoch(a.occurred_at) >= @sinceUnix
          AND NOT EXISTS (SELECT 1 FROM telegram_sends t WHERE t.alert_id = a.id)`,
    )
    .run({ at, sinceUnix }).changes
}

/** The sends of one account whose time has come, with their alerts, oldest first. */
export function dueTelegramSends(db: Db, nowUnix: number): { send: TelegramSend; alert: AlertEvent }[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM telegram_sends WHERE state = 'pending' AND unixepoch(next_at) <= ? ORDER BY unixepoch(updated_at, 'subsec'), alert_id`)
    .all(nowUnix)
  return rows.map(fromRow).flatMap((send) => {
    const alert = getAlert(db, send.alert_id)
    return alert === null ? [] : [{ send, alert }]
  })
}

/** A try is about to go out: counted, and the retry's time set — before the request, never after. */
export function countTelegramTry(db: Db, alertId: string, attempts: number, nextAt: string, at: string): number {
  return db
    .prepare(`UPDATE telegram_sends SET attempts = ?, next_at = ?, updated_at = ? WHERE alert_id = ? AND state = 'pending' AND attempts = ?`)
    .run(attempts, nextAt, at, alertId, attempts - 1).changes
}

export function markTelegramSent(db: Db, alertId: string, at: string): number {
  return db.prepare(`UPDATE telegram_sends SET state = 'sent', next_at = NULL, updated_at = ? WHERE alert_id = ? AND state = 'pending'`).run(at, alertId).changes
}

/** Two tries, and no answer that was a yes. The reason carries no secret: `telegram.ts` redacts it first. */
export function markTelegramFailed(db: Db, alertId: string, error: string, at: string): number {
  return db
    .prepare(`UPDATE telegram_sends SET state = 'failed', attempts = 2, next_at = NULL, error = ?, updated_at = ? WHERE alert_id = ? AND state = 'pending'`)
    .run(error.slice(0, 200), at, alertId).changes
}

/** The sends of the alerts shown on one of his day tabs. */
export function listTelegramSendsOfDay(db: Db, accountId: string, day: string): TelegramSend[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS.split(', ').map((column) => `t.${column}`).join(', ')}
         FROM telegram_sends t JOIN alert_events a ON a.id = t.alert_id
        WHERE a.account_id = ? AND a.day = ? ORDER BY t.alert_id`,
    )
    .all(accountId, day)
  return rows.map(fromRow)
}

export function listAllTelegramSends(db: Db): TelegramSend[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM telegram_sends ORDER BY alert_id`).all()
  return rows.map(fromRow)
}

export function putBackTelegramSend(db: Db, send: TelegramSend): void {
  db.prepare(`INSERT INTO telegram_sends (${COLUMNS}) VALUES (@alert_id, @state, @attempts, @next_at, @error, @updated_at)`).run(TelegramSendSchema.parse(send))
}
