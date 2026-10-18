import {
  MutedTodaySchema,
  TelegramMuteSchema,
  TelegramSkipSchema,
  type MutedToday,
  type TelegramMute,
  type TelegramSkip,
  type TelegramSkipReason,
} from '../../shared/schemas/telegram-prefs.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `telegram_skips` and `telegram_mutes_today` (migration 0035, FIELD-1C, D-585, D-586) — what kept an
 * alert from Telegram. An alert has a send or a skip, never both: the tick decides once, and both tables key on it.
 */

const SKIP_COLUMNS = 'alert_id, reason, skipped_at'
const MUTE_COLUMNS = 'account_id, broker_day, rule, subject, muted_at'

/** False when the alert already has a skip. */
export function recordTelegramSkip(db: Db, alertId: string, reason: TelegramSkipReason, at: string): boolean {
  return db.prepare(`INSERT INTO telegram_skips (${SKIP_COLUMNS}) VALUES (?, ?, ?) ON CONFLICT (alert_id) DO NOTHING`).run(alertId, reason, at).changes === 1
}

/** The skips of the alerts shown on one of his day tabs. */
export function listTelegramSkipsOfDay(db: Db, accountId: string, day: string): TelegramSkip[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT s.alert_id, s.reason, s.skipped_at FROM telegram_skips s JOIN alert_events a ON a.id = s.alert_id
        WHERE a.account_id = ? AND a.day = ? ORDER BY s.alert_id`,
    )
    .all(accountId, day)
  return rows.map((row) => TelegramSkipSchema.parse(row))
}

export function listAllTelegramSkips(db: Db): TelegramSkip[] {
  const rows: unknown[] = db.prepare(`SELECT ${SKIP_COLUMNS} FROM telegram_skips ORDER BY alert_id`).all()
  return rows.map((row) => TelegramSkipSchema.parse(row))
}

export function putBackTelegramSkip(db: Db, skip: TelegramSkip): void {
  db.prepare(`INSERT INTO telegram_skips (${SKIP_COLUMNS}) VALUES (@alert_id, @reason, @skipped_at)`).run(TelegramSkipSchema.parse(skip))
}

/**
 * «ساکت کردن امروز» on this alert's line: its rule and subject, for its broker day. The account's mutes of earlier
 * broker days go in the same write — they can no longer match anything (D-585).
 */
export function muteToday(db: Db, alert: AlertEvent, at: string): void {
  db.transaction(() => {
    db.prepare('DELETE FROM telegram_mutes_today WHERE account_id = ? AND broker_day < ?').run(alert.account_id, alert.broker_day)
    db.prepare(`INSERT INTO telegram_mutes_today (${MUTE_COLUMNS}) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .run(alert.account_id, alert.broker_day, alert.rule, alert.subject, at)
  })()
}

export function unmuteToday(db: Db, alert: AlertEvent): void {
  db.prepare('DELETE FROM telegram_mutes_today WHERE account_id = ? AND broker_day = ? AND rule = ? AND subject = ?')
    .run(alert.account_id, alert.broker_day, alert.rule, alert.subject)
}

/** Whether this alert's rule and subject are muted for its own broker day — the only day a mute counts for. */
export function isMutedToday(db: Db, alert: Pick<AlertEvent, 'account_id' | 'broker_day' | 'rule' | 'subject'>): boolean {
  return db
    .prepare('SELECT 1 FROM telegram_mutes_today WHERE account_id = ? AND broker_day = ? AND rule = ? AND subject = ?')
    .get(alert.account_id, alert.broker_day, alert.rule, alert.subject) !== undefined
}

/** The mutes that count for the alerts shown on one day tab: of the broker days those alerts belong to. */
export function listMutedTodayOfDay(db: Db, accountId: string, day: string): MutedToday[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT m.broker_day, m.rule, m.subject FROM telegram_mutes_today m
        WHERE m.account_id = ? AND m.broker_day IN (SELECT a.broker_day FROM alert_events a WHERE a.account_id = ? AND a.day = ?)
        ORDER BY m.broker_day, m.rule, m.subject`,
    )
    .all(accountId, accountId, day)
  return rows.map((row) => MutedTodaySchema.parse(row))
}

export function listAllTelegramMutes(db: Db): TelegramMute[] {
  const rows: unknown[] = db.prepare(`SELECT ${MUTE_COLUMNS} FROM telegram_mutes_today ORDER BY account_id, broker_day, rule, subject`).all()
  return rows.map((row) => TelegramMuteSchema.parse(row))
}

export function putBackTelegramMute(db: Db, mute: TelegramMute): void {
  db.prepare(`INSERT INTO telegram_mutes_today (${MUTE_COLUMNS}) VALUES (@account_id, @broker_day, @rule, @subject, @muted_at)`).run(TelegramMuteSchema.parse(mute))
}
