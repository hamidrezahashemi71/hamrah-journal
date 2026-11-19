import { z } from 'zod'

/**
 * **The account's switch for the plan executor, and how long a plan never sent stays open** (`account_guard_settings`,
 * migrations 0044 and 0077; EXEC-1 item 7, UX-11 item 14). Saved by their own form and route under Settings → «حساب»,
 * naming only their own columns — the pattern of the day's rules and the prop firm's (D-668).
 */
export const STALE_PLAN_MODES = ['ASK', 'AUTO_WITHDRAW', 'AUTO_MISSED'] as const
export const StalePlanModeSchema = z.enum(STALE_PLAN_MODES)
export type StalePlanMode = z.infer<typeof StalePlanModeSchema>

/** UX-11 item 14(b)(ii), his ruling: 60 by default; the table's CHECK `plan_lapse_minutes_is_a_span` (0077). */
export const PLAN_LAPSE_MINUTES = { min: 15, max: 720 } as const

export const execRuleFields = {
  /** «اجرای پلن از ژورنال» (E-7): 1 lets a #plan be sent, 0 never. Default OFF. */
  executor_enabled: z.union([z.literal(0), z.literal(1)]),
  /** «بستن خودکار پلن فرستاده‌نشده» (0077): minutes after it was written, last edited or triggered (`lapseOf`). */
  plan_lapse_minutes: z.int().min(PLAN_LAPSE_MINUTES.min).max(PLAN_LAPSE_MINUTES.max),
}

/** Read by the defaults, by a row that predates 0044 or 0077, and — as the same values in SQL — by their DEFAULTs. */
export const EXEC_DEFAULTS = { executor_enabled: 0, plan_lapse_minutes: 60 } as const satisfies Record<keyof typeof execRuleFields, unknown>

/**
 * A stored row that predates 0044 or 0077 restores as the migration would have left it — a backup taken before item 14
 * has no `plan_lapse_minutes` (data-integrity-reviewer's note 2).
 */
export const execRuleRowFields = {
  executor_enabled: execRuleFields.executor_enabled.default(EXEC_DEFAULTS.executor_enabled),
  plan_lapse_minutes: execRuleFields.plan_lapse_minutes.default(EXEC_DEFAULTS.plan_lapse_minutes),
}

/**
 * **`stale_plans` (0044), retired** (UX-11 item 14(d), his ruling: its rule became the lapse rule, D-1030). Still in the
 * table, so a backup carries it and a restore puts it back as it was; nothing reads it and no form writes it.
 */
export const retiredExecRowFields = {
  stale_plans: StalePlanModeSchema.default('ASK'),
}

export const ExecRulesSchema = z.strictObject(execRuleFields)
export type ExecRules = z.infer<typeof ExecRulesSchema>
