import { AlertPushSchema, PUSH_UNSENT, type AlertPush } from '../../shared/schemas/alert-push.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `alert_pushes` (migration 0019, 5L-A-2) — what became of each level-2 and level-3 alert on its way to
 * his phone.
 *
 * **Every change of state names the state it may leave**, in its `WHERE`, so a push only ever moves forward:
 * pending → queued → sent, or to unsent from either. `sent` and `unsent` are final: nothing is ever retried, which is
 * what "sent once" means across a restart. One correction, which is not a retry: a line the journal gave up as
 * expired whose acknowledgement then turns up **was** sent, and the row says so; a refusal by MetaTrader stays a
 * refusal. Instants arrive as arguments — this layer has no clock.
 */

const COLUMNS = 'alert_id, state, line_id, error_code, updated_at'
const fromRow = (row: unknown): AlertPush => AlertPushSchema.parse(row)

/** The first word on an alert's push: `pending`, or `unsent` with its reason. False when the alert already has a row. */
export function openPush(db: Db, push: AlertPush): boolean {
  const { changes } = db
    .prepare(`INSERT INTO alert_pushes (${COLUMNS}) VALUES (@alert_id, @state, @line_id, @error_code, @updated_at) ON CONFLICT (alert_id) DO NOTHING`)
    .run(AlertPushSchema.parse(push))
  return changes === 1
}

/**
 * **A push row for every recent level-2 or level-3 alert that has none**, whoever stored it — so a process that died
 * between storing an alert and opening its push leaves nothing behind (`data-integrity-reviewer`). "Recent" is the
 * caller's: an alert older than a line's lifetime is never pushed, so it is given no row, and neither is one fired
 * before 0019 existed.
 *
 * **Nor one he silenced** — «ساکت تا پایان روز» on its rule and subject for its broker day (UX-8 B1, D-981): one silence
 * quiets the alert everywhere, his phone too. No row, rather than an «unsent» one: nothing was refused, and 0019's codes
 * have no word for it.
 */
export function openMissingPushes(db: Db, at: string, sinceUnix: number): number {
  return db
    .prepare(
      `INSERT INTO alert_pushes (${COLUMNS})
       SELECT a.id, 'pending', NULL, NULL, @at FROM alert_events a
        WHERE a.level >= 2 AND unixepoch(a.occurred_at) >= @sinceUnix
          AND NOT EXISTS (SELECT 1 FROM alert_pushes p WHERE p.alert_id = a.id)
          AND NOT EXISTS (SELECT 1 FROM telegram_mutes_today m
                           WHERE m.account_id = a.account_id AND m.broker_day = a.broker_day AND m.rule = a.rule AND m.subject = a.subject)`,
    )
    .run({ at: AlertPushSchema.shape.updated_at.parse(at), sinceUnix }).changes
}

/** Every account that has a push not settled yet — each is settled every tick, whichever one MetaTrader is on. */
export function accountsWithOpenPushes(db: Db): string[] {
  const rows = db
    .prepare(`SELECT DISTINCT a.account_id AS id FROM alert_pushes p JOIN alert_events a ON a.id = p.alert_id WHERE p.state IN ('pending', 'queued') ORDER BY a.account_id`)
    .all() as { id: string }[]
  return rows.map((row) => row.id)
}

/** The lines of one account an acknowledgement may still settle: the queued ones, and those given up as expired since `sinceUnix`. */
export function linesAwaitingAck(db: Db, accountId: string, sinceUnix: number): string[] {
  const rows = db
    .prepare(
      `SELECT DISTINCT p.line_id AS line FROM alert_pushes p JOIN alert_events a ON a.id = p.alert_id
        WHERE a.account_id = @accountId AND p.line_id IS NOT NULL
          AND (p.state = 'queued' OR (p.state = 'unsent' AND p.error_code = @expired AND unixepoch(p.updated_at) >= @sinceUnix))`,
    )
    .all({ accountId, sinceUnix, expired: PUSH_UNSENT.expired }) as { line: string }[]
  return rows.map((row) => row.line)
}

/** The pushes of one account that are not settled yet — pending or queued — oldest alert first. */
export function listOpenPushes(db: Db, accountId: string): AlertPush[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS.split(', ').map((column) => `p.${column}`).join(', ')}
         FROM alert_pushes p JOIN alert_events a ON a.id = p.alert_id
        WHERE a.account_id = ? AND p.state IN ('pending', 'queued')
        ORDER BY unixepoch(a.occurred_at, 'subsec'), a.id`,
    )
    .all(accountId)
  return rows.map(fromRow)
}

/** The pushes of the alerts shown on one of his day tabs. */
export function listPushesOfDay(db: Db, accountId: string, day: string): AlertPush[] {
  const rows: unknown[] = db
    .prepare(
      `SELECT ${COLUMNS.split(', ').map((column) => `p.${column}`).join(', ')}
         FROM alert_pushes p JOIN alert_events a ON a.id = p.alert_id
        WHERE a.account_id = ? AND a.day = ? ORDER BY p.alert_id`,
    )
    .all(accountId, day)
  return rows.map(fromRow)
}

/** Pending alerts written into one queue line. An alert that is no longer pending is left as it is. */
export function queuePushes(db: Db, alertIds: readonly string[], lineId: string, at: string): void {
  const queue = db.prepare(`UPDATE alert_pushes SET state = 'queued', line_id = ?, updated_at = ? WHERE alert_id = ? AND state = 'pending'`)
  db.transaction(() => {
    for (const alertId of alertIds) queue.run(lineId, at, alertId)
  })()
}

/** The EA acknowledged a line as pushed: every alert queued on it is sent — also one the journal had given up as expired. */
export function markLineSent(db: Db, lineId: string, at: string): number {
  return db
    .prepare(
      `UPDATE alert_pushes SET state = 'sent', error_code = NULL, updated_at = ?
        WHERE line_id = ? AND (state = 'queued' OR (state = 'unsent' AND error_code = ?))`,
    )
    .run(at, lineId, PUSH_UNSENT.expired).changes
}

/** A queued line did not go out: refused by MetaTrader with its code, or never acknowledged before it expired. */
export function markLineUnsent(db: Db, lineId: string, errorCode: number, at: string): number {
  return db
    .prepare(`UPDATE alert_pushes SET state = 'unsent', error_code = ?, updated_at = ? WHERE line_id = ? AND state = 'queued'`)
    .run(errorCode, at, lineId).changes
}

/** A pending alert that will not be queued after all — the recorder stopped answering while it waited. */
export function markPendingUnsent(db: Db, alertId: string, errorCode: number, at: string): number {
  return db
    .prepare(`UPDATE alert_pushes SET state = 'unsent', error_code = ?, updated_at = ? WHERE alert_id = ? AND state = 'pending'`)
    .run(errorCode, at, alertId).changes
}

/** Every push, for a backup — ordered by its key so two backups of one journal are byte-equal. */
export function listAllPushes(db: Db): AlertPush[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM alert_pushes ORDER BY alert_id`).all()
  return rows.map(fromRow)
}

/** A push put back as it was, by a restore. Plain: the file was validated first, so a clash is a refusal, not a skip. */
export function putBackPush(db: Db, push: AlertPush): void {
  db.prepare(`INSERT INTO alert_pushes (${COLUMNS}) VALUES (@alert_id, @state, @line_id, @error_code, @updated_at)`).run(AlertPushSchema.parse(push))
}
