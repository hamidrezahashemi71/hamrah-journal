import { z } from 'zod'

/**
 * **«گفت‌وگو»'s three settings, per account** (`account_guard_settings`, migration 0048; AI-1A, D-796). Saved by their own
 * form and route under Settings → «حساب», naming only their own columns — the pattern of the exec rules (D-668). The
 * API key is not one of them: it is the journal's, in `secrets/anthropic.json` (D-795).
 */
export const AI_BUDGET_BOUNDS = { min: 1000, max: 2_000_000 } as const

/** As the API names it. Free text by scope-warden's cut: a list of models in the code goes stale (D-796). */
export const AiModelSchema = z.string().trim().regex(/^claude-[a-z0-9.-]{1,57}$/)

export const aiRuleFields = {
  ai_model: AiModelSchema,
  /** The day's hard stop, in tokens — input and output together, as the meter counts them. */
  ai_daily_budget_tokens: z.int().min(AI_BUDGET_BOUNDS.min).max(AI_BUDGET_BOUNDS.max),
  /** 1: the box opens only inside the MORNING / ALERT / EVENING gates ("locked", the default); 0: whenever no position is open. */
  ai_time_gates: z.union([z.literal(0), z.literal(1)]),
}

/** The owner's inputs of 2026-10-28 — and, as the same values in SQL, 0048's DEFAULTs. */
export const AI_DEFAULTS = {
  ai_model: 'claude-sonnet-5-5',
  ai_daily_budget_tokens: 50_000,
  ai_time_gates: 1,
} as const satisfies Record<keyof typeof aiRuleFields, unknown>

/** A stored row that predates 0048 restores as the migration would have left it. */
export const aiRuleRowFields = {
  ai_model: aiRuleFields.ai_model.default(AI_DEFAULTS.ai_model),
  ai_daily_budget_tokens: aiRuleFields.ai_daily_budget_tokens.default(AI_DEFAULTS.ai_daily_budget_tokens),
  ai_time_gates: aiRuleFields.ai_time_gates.default(AI_DEFAULTS.ai_time_gates),
}

export const AiRulesSchema = z.strictObject(aiRuleFields)
export type AiRules = z.infer<typeof AiRulesSchema>
