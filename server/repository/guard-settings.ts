import {
  AiRulesSchema,
  IdentitySettingsSchema,
  type IdentitySettings,
  PlanBuildRulesSchema,
  type PlanBuildRules,
  DayRulesSchema,
  DEFAULT_GUARD_SETTINGS,
  ExecRulesSchema,
  GuardSettingsRowSchema,
  GuardSettingsSchema,
  GuardThresholdsSchema,
  PropRulesSchema,
  type AiRules,
  type DayRules,
  type ExecRules,
  type GuardSettings,
  type GuardSettingsRow,
  type GuardThresholds,
  type PropRules,
} from '../../shared/schemas/guard-settings.ts'
import { VOICE_COLUMNS, VOICE_DEFAULTS, VoiceSettingsSchema, VoiceSwitchSchema, type VoiceColumn, type VoiceSettings } from '../../shared/schemas/voice-settings.ts'
import type { Db } from '../db/connection.ts'

/**
 * All SQL for `account_guard_settings` (migration 0018, 5L-A; the budget's four columns are 0020's, 5L-B1) — the live
 * guard's thresholds, the day's rules (0041, GREEN-2) and the prop firm's (0040, 0042; PROP-1, PROP-2), one row per
 * account.
 *
 * **An account with no row is guarded by his current rules** (`DEFAULT_GUARD_SETTINGS`): the defaults live in one
 * place, and nothing is written until he saves a form. `updated_at` arrives as an argument — this layer has no clock.
 *
 * **Three forms, three statements** (D-668, D-679): the account editor writes the thresholds, «قوانین روز» the day's
 * rules and «قوانین پراپ» the prop firm's, each naming only its own columns — so a save of one never writes back a copy
 * of another's it read earlier.
 * `end_moods` (0041) and `allowed_setups` (0046, null or an array) are JSON in the table and arrays everywhere above this file.
 */

const THRESHOLD_COLUMNS = [
  'no_stop_seconds', 'revenge_minutes', 'allowed_from_minute', 'allowed_to_minute', 'drawdown_max_bp',
  'budget_bp', 'lock_trigger_bp', 'lock_level_bp', 'rollover_minute', 'max_adds', 'auto_record',
  'ctx_with_bp', 'ctx_range_bp', 'ctx_against_bp', 'news_weight_bp',
] as const
/** 0041 and 0043, and 0097's four figures of a new plan's ceiling (SIZE-CEIL-1). */
const DAY_RULE_COLUMNS = [
  'max_trades_per_day', 'end_moods', 'balance_intraday', 'first_touch_warning', 'missed_urge_minutes',
  'plan_min_bp', 'day_stop_losses', 'day_stop_group_seconds', 'week_kill_r_hundredths',
] as const
const PROP_RULE_COLUMNS = [
  'prop_open_risk_max_bp', 'prop_floating_loss_max_bp', 'prop_basis',
  'prop_daily_dd_max_bp', 'prop_daily_dd_basis', 'prop_total_dd_max_bp', 'prop_total_dd_mode',
  'prop_phase', 'prop_target_bp', 'prop_min_trading_days',
  'strategy_max_dd_r_hundredths', 'survival_safety_hundredths', 'prop_chance_again', 'allowed_setups',
] as const
/** 0044 (EXEC-1) and 0077 (UX-11 item 14): the executor's switch, and the minutes a plan never sent stays open. */
const EXEC_RULE_COLUMNS = ['executor_enabled', 'plan_lapse_minutes'] as const
/**
 * **Columns no rule reads any more** — `stale_plans` (0044), whose rule became the lapse rule (D-1030). Still in the
 * table: a backup carries it and a restore puts it back, and nothing else names it — not the settings a reader gets.
 */
const RETIRED_COLUMNS = ['stale_plans'] as const
/** 0048 (AI-1A): «گفت‌وگو»'s model, daily budget and time gates. */
const AI_RULE_COLUMNS = ['ai_model', 'ai_daily_budget_tokens', 'ai_time_gates'] as const
/** 0051 (PLAN-3): the stop's ATR buffer by setup type, and K of «ورود دور از سطح پلن». */
const PLAN_BUILD_RULE_COLUMNS = ['stop_atr_sp2l_hundredths', 'stop_atr_blsh_hundredths', 'stop_atr_trend_hundredths', 'entry_far_atr_hundredths'] as const
/** 0062 (SMB7-C): his identity sentence and the 30-day one-setup challenge's start. */
const IDENTITY_COLUMNS = ['identity_text', 'setup_challenge_from'] as const
const ALL_COLUMNS: readonly string[] = [...THRESHOLD_COLUMNS, ...DAY_RULE_COLUMNS, ...PROP_RULE_COLUMNS, ...EXEC_RULE_COLUMNS, ...AI_RULE_COLUMNS, ...PLAN_BUILD_RULE_COLUMNS, ...IDENTITY_COLUMNS]
const SETTINGS = ALL_COLUMNS.join(', ')
/**
 * A backup's row: every setting, the retired columns, and the voices (0084, DESK-NOTIFY-1; 0090, ORDER-END-1) — which are not in
 * `ALL_COLUMNS`: no form's read or save names them, so a form's «ذخیره» can never write a voice back (`saveVoice`).
 */
const STORED = [...ALL_COLUMNS, ...RETIRED_COLUMNS, ...VOICE_COLUMNS]
const COLUMNS = `account_id, ${STORED.join(', ')}, updated_at`

/** The columns held as JSON text in the table and as arrays above it. */
const JSON_COLUMNS = ['end_moods', 'allowed_setups'] as const

/** A row as the table gives it, each JSON column read back into the array it was written from (a NULL stays null). */
function fromTable(row: Record<string, unknown>): Record<string, unknown> {
  const read = JSON_COLUMNS.flatMap((column): [string, unknown][] => { const text = row[column]; return typeof text === 'string' ? [[column, JSON.parse(text) as unknown]] : [] })
  return { ...row, ...Object.fromEntries(read) }
}

/** A row as the table takes it: each JSON column as its text; an absent or null one is left as it is. */
function toTable(row: object): Record<string, unknown> {
  const values = row as Record<string, unknown>
  const written = JSON_COLUMNS.flatMap((column): [string, string][] => { const value = values[column]; return Array.isArray(value) ? [[column, JSON.stringify(value)]] : [] })
  return { ...values, ...Object.fromEntries(written) }
}

/** The thresholds an account is guarded by: its row, or the defaults when it has none. */
export function getGuardSettings(db: Db, accountId: string): GuardSettings {
  const row = db.prepare(`SELECT ${SETTINGS} FROM account_guard_settings WHERE account_id = ?`).get(accountId) as Record<string, unknown> | undefined
  return row === undefined ? DEFAULT_GUARD_SETTINGS : GuardSettingsSchema.parse(fromTable(row))
}

/**
 * Write one form's columns — every one of them named, so a null is "off" and never "unchanged". An account with no
 * row yet takes the defaults for the other form's columns, exactly what it was guarded by before.
 */
function upsert(db: Db, accountId: string, columns: readonly string[], values: Record<string, unknown>, updatedAt: string): void {
  const defaults = toTable({ account_id: accountId, ...DEFAULT_GUARD_SETTINGS, updated_at: updatedAt })
  // A column outside the forms' set — a retired one, a voice — is inserted only by the write that names it (a restore, a
  // voice's press); a form's first save leaves it to the table's DEFAULT. Named in the update alone, a restore of a fresh
  // row would land the DEFAULT, not the backup's value (data-integrity-reviewer's MAJOR on 0084's design).
  const inserted = [...ALL_COLUMNS, ...columns.filter((column) => !ALL_COLUMNS.includes(column))]
  db.prepare(
    `INSERT INTO account_guard_settings (account_id, ${inserted.join(', ')}, updated_at)
     VALUES (@account_id, ${inserted.map((column) => `@${column}`).join(', ')}, @updated_at)
     ON CONFLICT (account_id) DO UPDATE SET
       ${columns.map((column) => `${column} = excluded.${column}`).join(', ')},
       updated_at = excluded.updated_at`,
  ).run({ ...defaults, ...toTable(values) })
}

/** The account editor's save: the thresholds, and only them. */
export function saveGuardThresholds(db: Db, accountId: string, thresholds: GuardThresholds, updatedAt: string): GuardSettings {
  upsert(db, accountId, THRESHOLD_COLUMNS, GuardThresholdsSchema.parse(thresholds), updatedAt)
  return getGuardSettings(db, accountId)
}

/** «قوانین روز»'s save: the day's rules, and only them. */
export function saveDayRules(db: Db, accountId: string, rules: DayRules, updatedAt: string): GuardSettings {
  upsert(db, accountId, DAY_RULE_COLUMNS, DayRulesSchema.parse(rules), updatedAt)
  return getGuardSettings(db, accountId)
}

/** «قوانین پراپ»'s save: the prop firm's rules, and only them (D-679). */
export function savePropRules(db: Db, accountId: string, rules: PropRules, updatedAt: string): GuardSettings {
  upsert(db, accountId, PROP_RULE_COLUMNS, PropRulesSchema.parse(rules), updatedAt)
  return getGuardSettings(db, accountId)
}

/** The «اجرا» form's save — the executor's switch and the minutes a plan never sent stays open, and only them (0044, 0077). */
export function saveExecRules(db: Db, accountId: string, rules: ExecRules, updatedAt: string): GuardSettings {
  upsert(db, accountId, EXEC_RULE_COLUMNS, ExecRulesSchema.parse(rules), updatedAt)
  return getGuardSettings(db, accountId)
}

/** «گفت‌وگو»'s save — the model, the day's budget and the time gates, and only them (0048, D-796). */
export function saveAiRules(db: Db, accountId: string, rules: AiRules, updatedAt: string): GuardSettings {
  upsert(db, accountId, AI_RULE_COLUMNS, AiRulesSchema.parse(rules), updatedAt)
  return getGuardSettings(db, accountId)
}

/** «قواعد پلن»'s save — the three stop buffers and K, and only them (0051, PLAN-3). */
export function savePlanBuildRules(db: Db, accountId: string, rules: PlanBuildRules, updatedAt: string): GuardSettings {
  upsert(db, accountId, PLAN_BUILD_RULE_COLUMNS, PlanBuildRulesSchema.parse(rules), updatedAt)
  return getGuardSettings(db, accountId)
}

/** «هویت و چالش»'s save — the sentence and the challenge's start, and only them (0062, SMB7-C). */
export function saveIdentity(db: Db, accountId: string, identity: IdentitySettings, updatedAt: string): GuardSettings {
  upsert(db, accountId, IDENTITY_COLUMNS, IdentitySettingsSchema.parse(identity), updatedAt)
  return getGuardSettings(db, accountId)
}

/** All three at once — every setting of the account. For the tests and the fixtures that set a whole account up. */
export function saveGuardSettings(db: Db, accountId: string, settings: GuardSettings, updatedAt: string): GuardSettings {
  // Every setting, named — a retired column is a restore's alone, and stays as the table holds it.
  upsert(db, accountId, ALL_COLUMNS, GuardSettingsSchema.parse(settings), updatedAt)
  return getGuardSettings(db, accountId)
}

/** The account's voices (0084, DESK-NOTIFY-1; 0090, ORDER-END-1): its row's, or `VOICE_DEFAULTS` when it has none. Read at each decision. */
export function getVoices(db: Db, accountId: string): VoiceSettings {
  const row = db.prepare(`SELECT ${VOICE_COLUMNS.join(', ')} FROM account_guard_settings WHERE account_id = ?`).get(accountId) as Record<string, unknown> | undefined
  return row === undefined ? VOICE_DEFAULTS : VoiceSettingsSchema.parse(row)
}

/**
 * **One voice switched — its own column, and only it** (D-1097). `upsert`'s shape with the voice named in both halves: a
 * first press on an account with no row creates it with every form default and the other voice at the table's DEFAULT;
 * a later press changes that one column (and `updated_at`). No form's save names a voice, so neither undoes the other.
 * The name is checked against `VOICE_COLUMNS` before it reaches the SQL text.
 */
export function saveVoice(db: Db, accountId: string, voice: VoiceColumn, on: boolean, updatedAt: string): VoiceSettings {
  const column = VoiceSwitchSchema.shape.voice.parse(voice)
  upsert(db, accountId, [column], { [column]: on ? 1 : 0 }, updatedAt)
  return getVoices(db, accountId)
}

/** Every stored row, for a backup — ordered so two backups of one journal are byte-equal. */
export function listAllGuardSettings(db: Db): GuardSettingsRow[] {
  const rows = db.prepare(`SELECT ${COLUMNS} FROM account_guard_settings ORDER BY account_id`).all() as Record<string, unknown>[]
  return rows.map((row) => GuardSettingsRowSchema.parse(fromTable(row)))
}

/** A row as it was, by a restore. One row per account: a second write replaces the first. */
export function putBackGuardSettings(db: Db, row: GuardSettingsRow): void {
  const { account_id, updated_at, ...settings } = GuardSettingsRowSchema.parse(row)
  upsert(db, account_id, STORED, settings, updated_at)
}
