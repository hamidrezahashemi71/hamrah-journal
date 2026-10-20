import {
  DEFAULT_GUARD_SETTINGS,
  GuardSettingsRowSchema,
  GuardSettingsSchema,
  type GuardSettings,
  type GuardSettingsRow,
} from '../../shared/schemas/guard-settings.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `account_guard_settings` (migration 0018, 5L-A; the budget's four columns are 0020's, 5L-B1) — the live
 * guard's thresholds, one row per account.
 *
 * **An account with no row is guarded by his current rules** (`DEFAULT_GUARD_SETTINGS`): the defaults live in one
 * place, and nothing is written until he saves the form. `updated_at` arrives as an argument — this layer has no clock.
 */

const THRESHOLD_COLUMNS = [
  'no_stop_seconds', 'revenge_minutes', 'max_trades_per_day', 'allowed_from_minute', 'allowed_to_minute', 'drawdown_max_bp',
  'budget_bp', 'lock_trigger_bp', 'lock_level_bp', 'rollover_minute', 'max_adds', 'auto_record',
  'ctx_with_bp', 'ctx_range_bp', 'ctx_against_bp', 'news_weight_bp',
  'prop_open_risk_max_bp', 'prop_floating_loss_max_bp', 'prop_basis',
] as const
const THRESHOLDS = THRESHOLD_COLUMNS.join(', ')
const COLUMNS = `account_id, ${THRESHOLDS}, updated_at`

/** The thresholds an account is guarded by: its row, or the defaults when it has none. */
export function getGuardSettings(db: Db, accountId: string): GuardSettings {
  const row: unknown = db.prepare(`SELECT ${THRESHOLDS} FROM account_guard_settings WHERE account_id = ?`).get(accountId)
  return row === undefined ? DEFAULT_GUARD_SETTINGS : GuardSettingsSchema.parse(row)
}

/** Write the whole row — every threshold is named, so a null is "off" and never "unchanged". */
export function saveGuardSettings(db: Db, accountId: string, settings: GuardSettings, updatedAt: string): GuardSettings {
  putBackGuardSettings(db, { account_id: accountId, ...GuardSettingsSchema.parse(settings), updated_at: updatedAt })
  return getGuardSettings(db, accountId)
}

/** Every stored row, for a backup — ordered so two backups of one journal are byte-equal. */
export function listAllGuardSettings(db: Db): GuardSettingsRow[] {
  const rows: unknown[] = db.prepare(`SELECT ${COLUMNS} FROM account_guard_settings ORDER BY account_id`).all()
  return rows.map((row) => GuardSettingsRowSchema.parse(row))
}

/** A row as it was, by a save or a restore. One row per account: a second write replaces the first. */
export function putBackGuardSettings(db: Db, row: GuardSettingsRow): void {
  db.prepare(
    `INSERT INTO account_guard_settings (${COLUMNS})
     VALUES (@account_id, ${THRESHOLD_COLUMNS.map((column) => `@${column}`).join(', ')}, @updated_at)
     ON CONFLICT (account_id) DO UPDATE SET
       ${THRESHOLD_COLUMNS.map((column) => `${column} = excluded.${column}`).join(', ')},
       updated_at = excluded.updated_at`,
  ).run(GuardSettingsRowSchema.parse(row))
}
