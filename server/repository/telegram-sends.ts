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
 * **Every recent alert of the chosen levels that has neither a send nor a skip** — asked of the table, as the phone's
 * pushes are (`openMissingPushes`), so a process that died between storing an alert and deciding its send leaves
 * nothing behind (`data-integrity-reviewer`), and an alert the gate held back is never back-filled (D-586). "Recent" is
 * the caller's, and short: turning Telegram on never sends the day. Oldest first, so a repeat sees the one before it.
 */
export function listAlertsAwaitingTelegram(db: Db, levels: readonly number[], sinceUnix: number): AlertEvent[] {
  if (levels.length === 0) return []
  const rows: { id: string }[] = db
    .prepare(
      `SELECT a.id FROM alert_events a
        WHERE a.level IN (${levels.map((level) => String(Math.trunc(level))).join(', ')}) AND unixepoch(a.occurred_at) >= ?
          AND NOT EXISTS (SELECT 1 FROM telegram_sends t WHERE t.alert_id = a.id)
          AND NOT EXISTS (SELECT 1 FROM telegram_skips s WHERE s.alert_id = a.id)
        ORDER BY unixepoch(a.occurred_at, 'subsec'), a.id`,
    )
    .all(sinceUnix) as { id: string }[]
  return rows.flatMap(({ id }) => {
    const alert = getAlert(db, id)
    return alert === null ? [] : [alert]
  })
}

/**
 * **The newest alert of this account, rule and subject that went to Telegram, or is on its way** — what a repeat is
 * measured against (D-586). A failed send is not one: the next alert of the key goes.
 */
export function lastTelegramSentOfKey(db: Db, key: Pick<AlertEvent, 'account_id' | 'rule' | 'subject'>): AlertEvent | null {
  const row = db
    .prepare(
      `SELECT a.id FROM alert_events a JOIN telegram_sends t ON t.alert_id = a.id
        WHERE a.account_id = ? AND a.rule = ? AND a.subject = ? AND t.state IN ('pending', 'sent')
        ORDER BY unixepoch(a.occurred_at, 'subsec') DESC, a.id DESC LIMIT 1`,
    )
    .get(key.account_id, key.rule, key.subject) as { id: string } | undefined
  return row === undefined ? null : getAlert(db, row.id)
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
