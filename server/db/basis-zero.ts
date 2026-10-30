import fs from 'node:fs'
import path from 'node:path'

import type { Backup } from '../../shared/schemas/backup.ts'
import type { Db } from './connection.ts'

/**
 * **The rows the guard measured on a day-start balance of 0 — one account, one day, deleted by migration 0050** (TERM-1
 * item 00, D-829, D-830; owner's ruling 2026-10-30).
 *
 * Alpari 53238766 was funded at 13:30 broker on 2026-10-30. Until D-829 its day-start balance derived as 0, so R4, R9,
 * R11, R15, R27, R28 and R30 fired "over" limits of 0.00 — R30 a daily-drawdown breach that never happened — and its one
 * pyramid leg was sized with no room. Those rows are not measurements — and R25, had one fired, and R18, which counts
 * them all. He chose to delete them (and the leg) rather than
 * read past them in eight readers: `0050_basis_zero_rows.sql` deletes exactly what `isBasisZeroAlert` / `isBasisZeroLeg`
 * name, `writeBasisZeroAudit` keeps a copy of them beside the pre-migration image first, and a restore of a backup that
 * still holds them puts them back no more than the migration left them (`basisZeroOf`).
 *
 * **Bounded to that login and those days**, so it can never match a row written after the fix — D-830 says why deletion
 * was right here and never is otherwise. Every rule is matched on the one figure it was measured against being 0.
 */
export const BASIS_ZERO_MIGRATION = '0050_basis_zero_rows.sql'
export const BASIS_ZERO_LOGIN = 53_238_766
export const BASIS_ZERO_LAST_DAY = '2026-10-30'

const MEASURED_AGAINST: Readonly<Record<string, string>> = {
  R4: 'limit_minor',
  R9: 'budget_minor',
  R11: 'budget_minor',
  R15: 'balance_at_day_start_minor',
  R27: 'basis_minor',
  R28: 'basis_minor',
  R30: 'base_minor',
  R25: 'base_risk_minor', // added by his ruling of 2026-10-30 (data-integrity-reviewer M2): its base is a percentage of the basis
}

/**
 * R18 is the day's summary line: it COUNTS the day's alerts, the false ones with them, and is frozen when written. On
 * those days it goes whole (his ruling, M1), and the guard writes it again — with the true count — on its first tick of
 * the next broker day, when it finds none (`recording.ts`'s `summary`).
 */
const COUNTS_THEM: ReadonlySet<string> = new Set(['R18'])

interface AlertLike { readonly rule: string; readonly broker_day: string; readonly measured: Readonly<Record<string, unknown>> }
interface LegLike { readonly broker_day: string; readonly room_before_minor: number; readonly allowed_risk_minor: number | null }

const ofThatDay = (login: number | null, brokerDay: string): boolean => login === BASIS_ZERO_LOGIN && brokerDay <= BASIS_ZERO_LAST_DAY

export function isBasisZeroAlert(alert: AlertLike, login: number | null): boolean {
  const key = MEASURED_AGAINST[alert.rule]
  return ofThatDay(login, alert.broker_day) && (COUNTS_THEM.has(alert.rule) || (key !== undefined && alert.measured[key] === 0))
}

/** A leg sized with no room and nothing allowed — on that day, only ever because the budget was a percentage of 0. */
export function isBasisZeroLeg(leg: LegLike, login: number | null): boolean {
  return ofThatDay(login, leg.broker_day) && leg.room_before_minor === 0 && leg.allowed_risk_minor === 0
}

/** What a restore leaves out of a backup that predates 0050: those alerts with everything hanging off them, and the leg. */
export function basisZeroOf(journal: Pick<Backup, 'accounts' | 'alert_events' | 'pyramid_legs'>): {
  readonly alertIds: ReadonlySet<string>
  readonly leg: (leg: Pick<LegLike, 'broker_day' | 'room_before_minor' | 'allowed_risk_minor'> & { readonly account_id: string }) => boolean
} {
  const login = new Map(journal.accounts.map((account) => [account.id, account.mt5_account_number]))
  const loginOf = (accountId: string): number | null => login.get(accountId) ?? null
  const alertIds = new Set((journal.alert_events ?? []).filter((alert) => isBasisZeroAlert(alert, loginOf(alert.account_id))).map((alert) => alert.id))
  return { alertIds, leg: (leg) => isBasisZeroLeg(leg, loginOf(leg.account_id)) }
}

/** The rows 0050 deletes, read as they stand — the alerts' and the legs', each with the tables that hang off an alert. */
export function basisZeroRows(db: Db): Record<'alert_events' | 'alert_pushes' | 'telegram_sends' | 'telegram_skips' | 'pyramid_legs', unknown[]> {
  const theirs = db.prepare('SELECT id FROM accounts WHERE mt5_account_number = ?').all(BASIS_ZERO_LOGIN) as { id: string }[]
  const ids = theirs.map((account) => account.id)
  if (ids.length === 0) return { alert_events: [], alert_pushes: [], telegram_sends: [], telegram_skips: [], pyramid_legs: [] }
  const marks = ids.map(() => '?').join(', ')
  const alerts = (db.prepare(`SELECT * FROM alert_events WHERE account_id IN (${marks}) AND broker_day <= ? ORDER BY occurred_at, id`).all(...ids, BASIS_ZERO_LAST_DAY) as (AlertLike & { id: string; measured: string })[])
    .filter((row) => isBasisZeroAlert({ ...row, measured: JSON.parse(row.measured) as Record<string, unknown> }, BASIS_ZERO_LOGIN))
  const alertIds = alerts.map((row) => row.id)
  const hanging = (table: string): unknown[] =>
    alertIds.length === 0 ? [] : db.prepare(`SELECT * FROM ${table} WHERE alert_id IN (${alertIds.map(() => '?').join(', ')})`).all(...alertIds)
  const legs = (db.prepare(`SELECT * FROM pyramid_legs WHERE account_id IN (${marks}) AND broker_day <= ?`).all(...ids, BASIS_ZERO_LAST_DAY) as LegLike[])
    .filter((row) => isBasisZeroLeg(row, BASIS_ZERO_LOGIN))
  return { alert_events: alerts, alert_pushes: hanging('alert_pushes'), telegram_sends: hanging('telegram_sends'), telegram_skips: hanging('telegram_skips'), pyramid_legs: legs }
}

/**
 * **The audit copy, written beside the pre-migration image before 0050 runs** (his ruling: "named in the migrate
 * output"). Every row 0050 is about to delete, whole, as JSON. Returns the file's path.
 */
export function writeBasisZeroAudit(db: Db, imageDir: string): string {
  const file = path.join(imageDir, '0050-deleted-rows.json')
  const rows = basisZeroRows(db)
  fs.writeFileSync(file, `${JSON.stringify({ migration: BASIS_ZERO_MIGRATION, decision: 'D-830', login: BASIS_ZERO_LOGIN, through_broker_day: BASIS_ZERO_LAST_DAY, ...rows }, null, 2)}\n`)
  return file
}
