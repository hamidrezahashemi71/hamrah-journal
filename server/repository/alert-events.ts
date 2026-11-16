import { AlertEventSchema, AlertVoidSchema, type AlertEvent, type AlertVoid } from '../../shared/schemas/alert-event.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `alert_events` (migration 0018, 5L-A) — every alert the live guard fired, with what it measured.
 *
 * **The UNIQUE key is the no-duplicate rule**: a rule fires once per account, broker day, subject and step, so the
 * guard re-deriving the same alert after a reconnect or a restart writes nothing. The day's rows are also the guard's
 * whole memory. Ids and instants arrive as arguments — this layer has no clock and makes no ids.
 *
 * **Raw or counted** (0072, D-1008): an alert proven wrong is voided — kept, with its `alert_voids` row — and every
 * reader that COUNTS alerts leaves it out (`COUNTED`): the day strip, the review's facts, the mistake proposals, the
 * challenge's breach. The guard's own memory (`listAlertsOfBrokerDay`) and the backup read them raw — its step numbers
 * and its dedupe must see every row. `alert-voids-honoured.test.ts` names who may read raw.
 */

const COLUMNS = 'id, account_id, rule, level, subject, step, broker_day, broker_time, day, occurred_at, measured'
const VALUES = '@id, @account_id, @rule, @level, @subject, @step, @broker_day, @broker_time, @day, @occurred_at, @measured'
/** An alert no void names — what every counting reader adds to its WHERE. */
export const COUNTED = 'NOT EXISTS (SELECT 1 FROM alert_voids v WHERE v.alert_id = alert_events.id)'

/** `measured` is JSON text in the table and an object everywhere else. */
function toRow(event: AlertEvent): Record<string, unknown> {
  const parsed = AlertEventSchema.parse(event)
  return { ...parsed, measured: JSON.stringify(parsed.measured) }
}

function fromRow(row: unknown): AlertEvent {
  const raw = row as { measured: string }
  return AlertEventSchema.parse({ ...raw, measured: JSON.parse(raw.measured) as unknown })
}

/** True when the alert is new — false when this rule already fired for this subject and step on this broker day. */
export function recordAlert(db: Db, event: AlertEvent): boolean {
  const { changes } = db
    .prepare(
      // `ON CONFLICT … DO NOTHING` on the one key, never `INSERT OR IGNORE`, which would also swallow a broken CHECK.
      `INSERT INTO alert_events (${COLUMNS}) VALUES (${VALUES})
       ON CONFLICT (account_id, broker_day, rule, subject, step) DO NOTHING`,
    )
    .run(toRow(event))
  return changes === 1
}

/** The alerts shown on one of his day tabs, in the order they fired — a voided one is not shown. */
export function listAlertsOfDay(db: Db, accountId: string, day: string): AlertEvent[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM alert_events WHERE account_id = ? AND day = ? AND ${COUNTED} ORDER BY unixepoch(occurred_at, 'subsec'), id`)
    .all(accountId, day)
  return rows.map(fromRow)
}

/** What the guard already fired on a broker day — its memory across a restart. RAW: a voided row keeps its step. */
export function listAlertsOfBrokerDay(db: Db, accountId: string, brokerDay: string): AlertEvent[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM alert_events WHERE account_id = ? AND broker_day = ? ORDER BY unixepoch(occurred_at, 'subsec'), id`)
    .all(accountId, brokerDay)
  return rows.map(fromRow)
}

/** A broker day's alerts as the record counts them — what the day's review, its export and analytics read (D-1008). */
export function listCountedAlertsOfBrokerDay(db: Db, accountId: string, brokerDay: string): AlertEvent[] {
  const rows: unknown[] = db
    .prepare(`SELECT ${COLUMNS} FROM alert_events WHERE account_id = ? AND broker_day = ? AND ${COUNTED} ORDER BY unixepoch(occurred_at, 'subsec'), id`)
    .all(accountId, brokerDay)
  return rows.map(fromRow)
}

/**
 * **Which rules alerted on these positions, on any day** (session 6) — what a `#trade`'s mistake proposals are derived
 * from. A subject is one position (`POSITION:n`) or, for a rule that judges a group, their numbers joined by `+`;
 * every group subject is handed back and `mistakeProposals` reads which positions it names. Nothing here names a card.
 */
export function listAlertsNaming(db: Db, accountId: string, positions: readonly string[]): { rule: string; subject: string }[] {
  if (positions.length === 0) return []
  return db
    .prepare(
      `SELECT DISTINCT rule, subject FROM alert_events
        WHERE account_id = ? AND (subject IN (${positions.map(() => '?').join(', ')}) OR instr(subject, '+') > 0) AND ${COUNTED}
        ORDER BY rule, subject`,
    )
    .all(accountId, ...positions) as { rule: string; subject: string }[]
}

/** One alert by its id — null when there is none. */
export function getAlert(db: Db, id: string): AlertEvent | null {
  const row: unknown = db.prepare(`SELECT ${COLUMNS} FROM alert_events WHERE id = ?`).get(id)
  return row === undefined ? null : fromRow(row)
}

/** Every alert, for a backup — ordered by id so two backups of one journal are byte-equal. */
export function listAllAlerts(db: Db): AlertEvent[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM alert_events ORDER BY id`).all()
  return rows.map(fromRow)
}

/** An alert put back as it was, by a restore. Plain: the file was validated first, so a clash is a refusal, not a skip. */
export function putBackAlert(db: Db, event: AlertEvent): void {
  db.prepare(`INSERT INTO alert_events (${COLUMNS}) VALUES (${VALUES})`).run(toRow(event))
}

/** Every void, for a backup — ordered by the alert's id, so two backups of one journal are byte-equal. */
export function listAllAlertVoids(db: Db): AlertVoid[] {
  const rows = db.prepare('SELECT alert_id, decision, reason, evidence, voided_at FROM alert_voids ORDER BY alert_id').all() as { evidence: string }[]
  return rows.map((row) => AlertVoidSchema.parse({ ...row, evidence: JSON.parse(row.evidence) as unknown }))
}

/**
 * A void put back by a restore — the file's own, or 0072's again on a file from before it (`restore-guard.ts`). The one
 * a row already has stands: `ON CONFLICT … DO NOTHING` on the alert's id, so both may name the same alert.
 */
export function putBackAlertVoid(db: Db, row: AlertVoid): void {
  const parsed = AlertVoidSchema.parse(row)
  db.prepare(`INSERT INTO alert_voids (alert_id, decision, reason, evidence, voided_at) VALUES (@alert_id, @decision, @reason, @evidence, @voided_at)
              ON CONFLICT (alert_id) DO NOTHING`).run({ ...parsed, evidence: JSON.stringify(parsed.evidence) })
}

export function countAlerts(db: Db, accountId: string): number {
  const row = db.prepare('SELECT COUNT(*) AS alerts FROM alert_events WHERE account_id = ?').get(accountId) as { alerts: number }
  return row.alerts
}
