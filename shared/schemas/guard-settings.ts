import { z } from 'zod'

import { MoodSchema, MOODS, type Mood } from './day-mood.ts'
import { NOT_ONE_LINE } from './one-line.ts'
import { IdSchema, IsoInstantSchema } from './primitives.ts'
import { AI_DEFAULTS, aiRuleFields, aiRuleRowFields } from './ai-settings.ts'
import { CEILING_BOUNDS, CEILING_DEFAULTS, ceilingFields, ceilingRowFields } from './ceiling-settings.ts'
import { EXEC_DEFAULTS, execRuleFields, execRuleRowFields, retiredExecRowFields } from './exec-settings.ts'
import { IDENTITY_DEFAULTS, identityFields, identityRowFields } from './identity-settings.ts'
import { PLAN_BUILD_DEFAULTS, planBuildRuleFields, planBuildRuleRowFields } from './plan-build-settings.ts'
import { PROP_BOUNDS, PROP_DEFAULTS, propRuleFields, propRuleRowFields } from './prop-rules.ts'
import { voiceRowFields } from './voice-settings.ts'

export { AI_DEFAULTS, AiRulesSchema, type AiRules } from './ai-settings.ts'
export { EXEC_DEFAULTS, ExecRulesSchema, type ExecRules, type StalePlanMode } from './exec-settings.ts'
export { IDENTITY_DEFAULTS, IdentitySettingsSchema, type IdentitySettings } from './identity-settings.ts'
export { PLAN_BUILD_DEFAULTS, PlanBuildRulesSchema, type PlanBuildRules } from './plan-build-settings.ts'
export { DEFAULT_PROP_RULES, PropRulesSchema, type DailyDdBasis, type PropBasis, type PropPhase, type PropRules, type TotalDdMode } from './prop-rules.ts'

/**
 * **The live guard's thresholds that are not already on the account** (`account_guard_settings`, migration 0018; 5L-A,
 * HAMRAH_LIVE_ASSISTANT_SPEC §1.6: "every threshold is an account setting he can change").
 *
 * A null switches its rule off. R1's limit and R4's are the account's own `daily_loss_max_bp` and `risk_pct_max_bp`,
 * so one rule never has two numbers. The DDL holds the same ranges by name; this is the row as the code reads it.
 */
/**
 * His current rules for the budget and the profit lock (Addendum B, rulings B1 and B3: 2%, +2%, +1%), and no end of the
 * broker's day until he has measured it (V7). One object, read three times: by `DEFAULT_GUARD_SETTINGS`, by a stored
 * row that predates migration 0020, and — as the same numbers in SQL — by 0020's own back-fill.
 */
const BUDGET_DEFAULTS = { budget_bp: 200, lock_trigger_bp: 200, lock_level_bp: 100, rollover_minute: null } as const

/**
 * **The least and the most of each threshold that is a count or a percentage** — what the schema below is built from,
 * and what the form's step buttons stop at (UX-3 item 2). One copy: a range widened here widens the route's refusal and
 * the buttons together. The values are the ones the fields held as literals; the DDL holds the same ranges by name.
 */
export const GUARD_BOUNDS = {
  no_stop_seconds: { min: 1, max: 3600 },
  revenge_minutes: { min: 1, max: 1440 },
  max_trades_per_day: { min: 1, max: 1000 },
  drawdown_max_bp: { min: 1, max: 10_000 },
  budget_bp: { min: 1, max: 10_000 },
  lock_trigger_bp: { min: 1, max: 10_000 },
  lock_level_bp: { min: 1, max: 10_000 },
  max_adds: { min: 0, max: 10 },
  ctx_with_bp: { min: 0, max: 10_000 },
  ctx_range_bp: { min: 0, max: 10_000 },
  ctx_against_bp: { min: 0, max: 10_000 },
  news_weight_bp: { min: 0, max: 10_000 },
  ...PROP_BOUNDS,
  ...CEILING_BOUNDS,
} as const

const within = (bounds: { readonly min: number; readonly max: number }) => z.int().min(bounds.min).max(bounds.max).nullable()
/** A weight is always some number — 1.00 is how "no weighting" is said — so never null (0033's NOT NULL). */
const weight = (bounds: { readonly min: number; readonly max: number }) => z.int().min(bounds.min).max(bounds.max)

const fields = {
  /** R3: an open position with no stop for this long. */
  no_stop_seconds: within(GUARD_BOUNDS.no_stop_seconds),
  /** R5: a new position this soon after a losing close. */
  revenge_minutes: within(GUARD_BOUNDS.revenge_minutes),
  /** R7: the hours he allows himself, as minutes of his own day; `from > to` is a window across midnight. */
  allowed_from_minute: z.int().min(0).max(1439).nullable(),
  allowed_to_minute: z.int().min(0).max(1439).nullable(),
  /** R8: drawdown from the account's closed-balance peak, in basis points of that peak. */
  drawdown_max_bp: within(GUARD_BOUNDS.drawdown_max_bp),
  /** R9: the daily risk budget, in basis points of the balance at broker-day start (Addendum B, B1). */
  budget_bp: within(GUARD_BOUNDS.budget_bp),
  /** R13: the day's P/L at which the profit lock begins, and the profit the stops must then keep — both of that balance. */
  lock_trigger_bp: within(GUARD_BOUNDS.lock_trigger_bp),
  lock_level_bp: within(GUARD_BOUNDS.lock_level_bp),
  /** R14: when the broker's day ends, as a minute of the BROKER's day. His own measurement (V7); null until he types it. */
  rollover_minute: z.int().min(0).max(1439).nullable(),
  /** R12: the most adds one pyramid may have — 2 is three legs (Addendum B, B8). 0 allows none; null is off. */
  max_adds: within(GUARD_BOUNDS.max_adds),
  /**
   * Whether the guard writes a `#trade` when a position opens and a `#result` at each exit deal, without a press
   * (5L-B, spec §3 L-B). 1 is on, 0 is off — a switch, so never null. Stored as the integer SQLite holds.
   */
  auto_record: z.union([z.literal(0), z.literal(1)]),
  /** CTX-1 (D-560): the size's weight when the position is with the day's context, in a range, or against it. */
  ctx_with_bp: weight(GUARD_BOUNDS.ctx_with_bp),
  ctx_range_bp: weight(GUARD_BOUNDS.ctx_range_bp),
  ctx_against_bp: weight(GUARD_BOUNDS.ctx_against_bp),
  /** CTX-1 (D-560): the size's weight within ±30 minutes of a high-impact release on one of the symbol's currencies. */
  news_weight_bp: weight(GUARD_BOUNDS.news_weight_bp),
}

/** Strictly in `MOODS`' order — which is each mood at most once. */
const inPickerOrder = (moods: readonly Mood[]): boolean => moods.every((mood, index) => index === 0 || MOODS.indexOf(mood) > MOODS.indexOf(moods[index - 1] ?? mood))

/**
 * **The day's rules** (GREEN-2, D-668) — the three settings «قوانین روز» edits, under Settings → «حساب». Stored on the
 * same row as the thresholds, but written by their own route and their own statement, so neither form can carry a
 * stale copy of the other's values over a save.
 */
export const FIRST_TOUCH_WARNING_MAX = 120
export const MISSED_URGE_MINUTES_MAX = 240

const dayRuleFields = {
  /** R6 (Q2): the positions he may open in a broker day — the last one is the Nth (D-662). Null is off. */
  max_trades_per_day: within(GUARD_BOUNDS.max_trades_per_day),
  /**
   * R29 (Q1, D-663): the moods that end the day. Each once, in the picker's order — so two saves of one choice are
   * byte-equal. Empty is off. Stored as a JSON array (0041's `end_moods_is_an_array`); the names are refused here.
   */
  end_moods: z.array(MoodSchema).refine(inPickerOrder, 'expected each mood once, in the picker’s order'),
  /** G8 (D-664): 1 shows the balance during the day, 0 hides it; null is "by the account's type" (`balanceShown`). */
  balance_intraday: z.union([z.literal(0), z.literal(1)]).nullable(),
  /** GREEN-3 A (D-686): the sizing panel's ⚠ row on a FIRST_TOUCH plan, in his words — `first_touch_warning_is_one_line`. */
  first_touch_warning: z
    .string()
    .refine((text) => { const length = Array.from(text).length; return length >= 1 && length <= FIRST_TOUCH_WARNING_MAX }, `expected 1 to ${String(FIRST_TOUCH_WARNING_MAX)} characters`)
    .refine((text) => text === text.trim() && !NOT_ONE_LINE.test(text), 'expected one line with no space at either end'),
  /** GREEN-3 B (D-686): how long after a plan is marked missed the panel asks «حس جبران؟». 0 is off. */
  missed_urge_minutes: z.int().min(0).max(MISSED_URGE_MINUTES_MAX),
  ...ceilingFields, // SIZE-CEIL-1 (0097, D-1251): the four figures of a new plan's ceiling
}

/**
 * His three (§6 Q1, the brief's default), the balance by the account's type, and GREEN-3's two in the brief's words —
 * read as `PROP_DEFAULTS` is: by the defaults, by a row that predates 0041/0043, and by their SQL.
 */
const DAY_RULE_DEFAULTS = {
  max_trades_per_day: null, end_moods: ['IMPATIENT', 'GREEDY', 'ANGRY'], balance_intraday: null,
  first_touch_warning: 'تاچ اول — دو برندهٔ تاچ اول هر دو زیر 0.5R بودند', missed_urge_minutes: 60,
  ...CEILING_DEFAULTS,
} as const satisfies Record<keyof typeof dayRuleFields, unknown>

/** His v1 rule (owner's brief, 2026-10-14): 1.00 · 0.75 · 0.50, and 0.50 near the news — read as `BUDGET_DEFAULTS` is: by the defaults, by a row that predates 0033, and by 0033's SQL. */
const WEIGHT_DEFAULTS = { ctx_with_bp: 10_000, ctx_range_bp: 7_500, ctx_against_bp: 5_000, news_weight_bp: 5_000 } as const

/** On unless he switches it off (owner's brief, 2026-10-11) — read by the defaults, by a row that predates 0022, and by 0022's SQL. */
const AUTO_RECORD_DEFAULT = 1

/** Ruling B8's default, read as `BUDGET_DEFAULTS` is: by the defaults, by a row that predates 0021, and by 0021's SQL. */
const MAX_ADDS_DEFAULT = 2

interface Hours {
  readonly allowed_from_minute: number | null
  readonly allowed_to_minute: number | null
}

/** Both ends or neither, and never an empty window — `allowed_hours_are_both_or_neither` and `…_are_a_window`. */
const hoursAreAWindow = (hours: Hours): boolean =>
  hours.allowed_from_minute === null ? hours.allowed_to_minute === null : hours.allowed_to_minute !== null && hours.allowed_from_minute !== hours.allowed_to_minute

const HOURS_MESSAGE = 'the allowed hours need both a start and a different end, or neither'

interface Lock {
  readonly lock_trigger_bp: number | null
  readonly lock_level_bp: number | null
}

/** Both or neither, and the level never above the trigger — `profit_lock_is_both_or_neither` and `…_level_within_trigger`. */
const lockIsAPair = (lock: Lock): boolean =>
  lock.lock_trigger_bp === null ? lock.lock_level_bp === null : lock.lock_level_bp !== null && lock.lock_level_bp <= lock.lock_trigger_bp

const LOCK = { message: 'the profit lock needs both its trigger and a level no higher than it, or neither', path: ['lock_level_bp'] }

/** What the account editor's form saves: every threshold, and none of the day's rules (D-668) nor the prop firm's (D-679). */
export const GuardThresholdsSchema = z.strictObject(fields).refine(hoursAreAWindow, HOURS_MESSAGE).refine(lockIsAPair, LOCK)

/** What «قوانین روز» saves: the day's rules — 0041's three, 0043's two and 0097's four — and nothing else (D-668, D-686, D-1251). */
export const DayRulesSchema = z.strictObject(dayRuleFields)

/** The whole set an account is guarded by — what the guard and every reader take. */
export const GuardSettingsSchema = z.strictObject({ ...fields, ...dayRuleFields, ...propRuleFields, ...execRuleFields, ...aiRuleFields, ...planBuildRuleFields, ...identityFields }).refine(hoursAreAWindow, HOURS_MESSAGE).refine(lockIsAPair, LOCK)

/**
 * The stored row — what a backup carries. **The four budget fields, `max_adds`, `auto_record`, the four weights, the ten prop fields, the two day rules of 0041 and the four of 0097 default
 * here and only here**: a backup taken before 0020 (or 0021, 0022, 0033, 0040, 0041, 0042) holds rows without them, and such a row restores as the migration would have left it. The form's own schema above
 * has no default — it is the whole set every time, so a key left out is a refusal, never "unchanged" (D-139).
 */
export const GuardSettingsRowSchema = z
  .strictObject({
    account_id: IdSchema,
    ...fields,
    ...dayRuleFields,
    ...ceilingRowFields,
    ...propRuleFields,
    ...execRuleFields,
    ...aiRuleFields,
    ...planBuildRuleFields,
    ...identityFields,
    budget_bp: fields.budget_bp.default(BUDGET_DEFAULTS.budget_bp),
    lock_trigger_bp: fields.lock_trigger_bp.default(BUDGET_DEFAULTS.lock_trigger_bp),
    lock_level_bp: fields.lock_level_bp.default(BUDGET_DEFAULTS.lock_level_bp),
    rollover_minute: fields.rollover_minute.default(BUDGET_DEFAULTS.rollover_minute),
    max_adds: fields.max_adds.default(MAX_ADDS_DEFAULT),
    auto_record: fields.auto_record.default(AUTO_RECORD_DEFAULT),
    ctx_with_bp: fields.ctx_with_bp.default(WEIGHT_DEFAULTS.ctx_with_bp),
    ctx_range_bp: fields.ctx_range_bp.default(WEIGHT_DEFAULTS.ctx_range_bp),
    ctx_against_bp: fields.ctx_against_bp.default(WEIGHT_DEFAULTS.ctx_against_bp),
    news_weight_bp: fields.news_weight_bp.default(WEIGHT_DEFAULTS.news_weight_bp),
    ...propRuleRowFields,
    ...execRuleRowFields,
    ...retiredExecRowFields,
    ...aiRuleRowFields,
    ...planBuildRuleRowFields,
    ...identityRowFields,
    ...voiceRowFields, // 0084 (DESK-NOTIFY-1), 0090 (ORDER-END-1): the voices — kept by a backup, never in the forms' set
    end_moods: dayRuleFields.end_moods.default([...DAY_RULE_DEFAULTS.end_moods]),
    balance_intraday: dayRuleFields.balance_intraday.default(DAY_RULE_DEFAULTS.balance_intraday),
    first_touch_warning: dayRuleFields.first_touch_warning.default(DAY_RULE_DEFAULTS.first_touch_warning),
    missed_urge_minutes: dayRuleFields.missed_urge_minutes.default(DAY_RULE_DEFAULTS.missed_urge_minutes),
    updated_at: IsoInstantSchema,
  })
  .refine(hoursAreAWindow, HOURS_MESSAGE)
  .refine(lockIsAPair, LOCK)

export type GuardSettings = z.infer<typeof GuardSettingsSchema>
export type GuardThresholds = z.infer<typeof GuardThresholdsSchema>
export type DayRules = z.infer<typeof DayRulesSchema>
export type GuardSettingsRow = z.infer<typeof GuardSettingsRowSchema>

/**
 * **His current rules — what an account with no row is guarded by** (spec §3 L-A's defaults). Defined here and nowhere
 * else: migration 0018 seeds nothing. R6 and R7 are off until he sets them, and so is R14: the end of the broker's day is
 * his to measure first (V7). The budget and the profit lock are Addendum B's rulings B1 and B3 (2%, +2%, +1%).
 */
export const DEFAULT_GUARD_THRESHOLDS: GuardThresholds = {
  no_stop_seconds: 60,
  revenge_minutes: 15,
  allowed_from_minute: null,
  allowed_to_minute: null,
  drawdown_max_bp: 300,
  ...BUDGET_DEFAULTS,
  max_adds: MAX_ADDS_DEFAULT,
  auto_record: AUTO_RECORD_DEFAULT,
  ...WEIGHT_DEFAULTS,
}

/**
 * The thresholds, and the day's rules and the prop firm's beside them (D-668, D-679): R6 off, his three moods, the
 * balance by the account's type, and every prop rule off.
 */
export const DEFAULT_GUARD_SETTINGS: GuardSettings = {
  ...DEFAULT_GUARD_THRESHOLDS,
  ...DAY_RULE_DEFAULTS,
  ...PROP_DEFAULTS,
  ...EXEC_DEFAULTS,
  ...AI_DEFAULTS,
  ...PLAN_BUILD_DEFAULTS,
  ...IDENTITY_DEFAULTS,
  end_moods: [...DAY_RULE_DEFAULTS.end_moods],
}
