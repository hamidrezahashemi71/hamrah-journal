import { z } from 'zod'

/**
 * **The account's switch for the plan executor, and what the day's first open does with yesterday's open plans**
 * (`account_guard_settings`, migration 0044; EXEC-1 item 7, PLAN-SWEEP item 2). Saved by their own form and route
 * under Settings → «حساب», naming only their own columns — the pattern of the day's rules and the prop firm's (D-668).
 */
export const STALE_PLAN_MODES = ['ASK', 'AUTO_WITHDRAW', 'AUTO_MISSED'] as const
export const StalePlanModeSchema = z.enum(STALE_PLAN_MODES)
export type StalePlanMode = z.infer<typeof StalePlanModeSchema>

export const execRuleFields = {
  /** «اجرای پلن از ژورنال» (E-7): 1 lets a #plan be sent, 0 never. Default OFF. */
  executor_enabled: z.union([z.literal(0), z.literal(1)]),
  /** PLAN-SWEEP: ASK (the dialog) · AUTO_WITHDRAW · AUTO_MISSED. */
  stale_plans: StalePlanModeSchema,
}

/** Read by the defaults, by a row that predates 0044, and — as the same values in SQL — by 0044's DEFAULTs. */
export const EXEC_DEFAULTS = { executor_enabled: 0, stale_plans: 'ASK' } as const satisfies Record<keyof typeof execRuleFields, unknown>

/** A stored row that predates 0044 restores as the migration would have left it. */
export const execRuleRowFields = {
  executor_enabled: execRuleFields.executor_enabled.default(EXEC_DEFAULTS.executor_enabled),
  stale_plans: execRuleFields.stale_plans.default(EXEC_DEFAULTS.stale_plans),
}

export const ExecRulesSchema = z.strictObject(execRuleFields)
export type ExecRules = z.infer<typeof ExecRulesSchema>
