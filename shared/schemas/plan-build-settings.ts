import { z } from 'zod'

import { KHundredthsSchema } from './plan-sources.ts'

/**
 * **«قواعد پلن» — how «ساخت #plan» places a stop, and when an entry is far from its level** (`account_guard_settings`,
 * migration 0051; PLAN-3, D-836). Saved by their own form and route under Settings → «حساب», naming only their own
 * columns — the pattern of the AI and exec rules (D-668). All four are multiples of ATR(14, M5), in hundredths: no
 * constant in price units (RESEARCH_RULES R3).
 */
export const planBuildRuleFields = {
  /** The stop's buffer beyond the structure, by the plan's setup type (owner's ruling: 1.00 for all three). */
  stop_atr_sp2l_hundredths: KHundredthsSchema,
  stop_atr_blsh_hundredths: KHundredthsSchema,
  stop_atr_trend_hundredths: KHundredthsSchema,
  /** K: an entry farther than K × ATR from the plan's level warns «ورود دور از سطح پلن» (owner's brief: 0.50). */
  entry_far_atr_hundredths: KHundredthsSchema,
}

/** The owner's rulings of 2026-10-30 — and, as the same values in SQL, 0051's DEFAULTs. */
export const PLAN_BUILD_DEFAULTS = {
  stop_atr_sp2l_hundredths: 100,
  stop_atr_blsh_hundredths: 100,
  stop_atr_trend_hundredths: 100,
  entry_far_atr_hundredths: 50,
} as const satisfies Record<keyof typeof planBuildRuleFields, unknown>

/** A stored row that predates 0051 restores as the migration would have left it. */
export const planBuildRuleRowFields = {
  stop_atr_sp2l_hundredths: planBuildRuleFields.stop_atr_sp2l_hundredths.default(PLAN_BUILD_DEFAULTS.stop_atr_sp2l_hundredths),
  stop_atr_blsh_hundredths: planBuildRuleFields.stop_atr_blsh_hundredths.default(PLAN_BUILD_DEFAULTS.stop_atr_blsh_hundredths),
  stop_atr_trend_hundredths: planBuildRuleFields.stop_atr_trend_hundredths.default(PLAN_BUILD_DEFAULTS.stop_atr_trend_hundredths),
  entry_far_atr_hundredths: planBuildRuleFields.entry_far_atr_hundredths.default(PLAN_BUILD_DEFAULTS.entry_far_atr_hundredths),
}

export const PlanBuildRulesSchema = z.strictObject(planBuildRuleFields)
export type PlanBuildRules = z.infer<typeof PlanBuildRulesSchema>
