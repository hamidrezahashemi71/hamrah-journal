import { z } from 'zod'

import { GradeSchema } from './grade.ts'
import { ScaledPriceSchema } from './primitives.ts'
import { assertPlanSourcesHold, PlanSourcesSchema, type PlanSources } from './plan-sources.ts'

/**
 * **A #plan's grade, the derivation it was built from, and the rules it is to be executed by** (PLAN-3, migration 0051,
 * D-835…D-839). Each rule below is one the table holds too (D-087).
 *
 * - `grade` is his, on the create and the patch of a #plan; on a #trade it is copied from the plan when the two are
 *   linked, once (`server/repository/card-link.ts`), so an outcome is never regraded by a later edit of its plan.
 * - `plan_sources` and the five rule columns are **written once, with the plan** — out of the patch and of the
 *   repository's UPDATE (`PLAN_WRITE_ONCE_COLUMNS`). They are what «ساخت #plan» derived; a figure he types afterwards is
 *   «دستی» by comparison with them, and the rules are SIG-A's to evaluate later (stored and shown only, here).
 * - **Except the invalidation, since PLAN-CANCEL-1A** (his ruling of 2026-11-20 13:57, D-1043): «ابطال بعد از پر شدن» is
 *   his to write and edit in the plan form's box — in the create and the patch, tracked by the history; «ساخت #plan»
 *   still seeds it at the structure, and a level he types reads «دستی» against it. It is no longer held to the
 *   structure, nor cleared when the side or symbol moves (the write path refuses a level the move would leave wrong).
 */

/** `grade_is_known` (`grade.ts`): on a #plan and a #trade alike. Null on everything written before 0051. */
export const GRADE_PAYLOAD = { grade: GradeSchema.nullable().default(null) }

/** `invalidation_kind_is_known` — an M5 close beyond the level, or any trade beyond it (SP2L's «کف پایین‌تر از کف بیس»). */
export const INVALIDATION_KINDS = ['M5_CLOSE_BEYOND', 'TRADES_BEYOND'] as const
export const InvalidationKindSchema = z.enum(INVALIDATION_KINDS)
export type InvalidationKind = z.infer<typeof InvalidationKindSchema>

/** `at_1r_action_is_known` — «سربه‌سر», or a partial and then break-even (checklist v2 §17). */
export const AT_1R_ACTIONS = ['BREAKEVEN', 'PARTIAL_BREAKEVEN'] as const
export const At1rActionSchema = z.enum(AT_1R_ACTIONS)
export type At1rAction = z.infer<typeof At1rActionSchema>

/** `leg2_condition_is_known` — a second leg only on a fresh M5 signal in direction (with the first at break-even, B6), or none. */
export const LEG2_CONDITIONS = ['FRESH_M5_SIGNAL', 'NONE'] as const
export const Leg2ConditionSchema = z.enum(LEG2_CONDITIONS)
export type Leg2Condition = z.infer<typeof Leg2ConditionSchema>

/** `exit_by_is_a_minute_of_the_day` — a minute of HIS day, R7's clock. */
export const MinuteOfDaySchema = z.int().min(0).max(1439)

/** The five rule columns, in DDL order. */
export const PLAN_RULE_COLUMNS = ['invalidation_kind', 'invalidation_level_scaled', 'at_1r_action', 'leg2_condition', 'exit_by_minute'] as const

/** What «ساخت #plan» derives, with the plan — the kind-conditional columns of a #plan's derivation. */
export const PLAN_BUILD_COLUMNS = ['plan_sources', ...PLAN_RULE_COLUMNS] as const

/** The invalidation: derived by «ساخت #plan», his to edit since PLAN-CANCEL-1A (0079, D-1043). */
export const PLAN_INVALIDATION_COLUMNS = ['invalidation_kind', 'invalidation_level_scaled'] as const

/** What stays written once, with the plan: out of the patch and of the repository's UPDATE (D-087's two places). */
export const PLAN_WRITE_ONCE_COLUMNS = ['plan_sources', 'at_1r_action', 'leg2_condition', 'exit_by_minute'] as const satisfies readonly Exclude<(typeof PLAN_BUILD_COLUMNS)[number], (typeof PLAN_INVALIDATION_COLUMNS)[number]>[]

/** As the row and a #plan's payload declare them: null on everything written before 0051 (D-074). */
export const PLAN_BUILD_PAYLOAD = {
  plan_sources: PlanSourcesSchema.nullable().default(null),
  invalidation_kind: InvalidationKindSchema.nullable().default(null),
  invalidation_level_scaled: ScaledPriceSchema.nullable().default(null),
  at_1r_action: At1rActionSchema.nullable().default(null),
  leg2_condition: Leg2ConditionSchema.nullable().default(null),
  exit_by_minute: MinuteOfDaySchema.nullable().default(null),
}

export type PlanRules = { readonly [Column in (typeof PLAN_RULE_COLUMNS)[number]]: z.infer<(typeof PLAN_BUILD_PAYLOAD)[Column]> }

/** Read by a patch: a built plan whose side or symbol changes is no longer its derivation's (`updateCard` clears it). */
export const BUILD_INPUTS = ['direction', 'symbol'] as const

/**
 * `invalidation_level_goes_with_its_kind`, and a derivation that holds together and is **this card's**: built for its side
 * and its symbol (`data-integrity-reviewer`, PLAN-3 — a SHORT's rules saved on a LONG would be evaluated by SIG-A the wrong
 * way round). Its invalidation is no longer held to the structure (PLAN-CANCEL-1A): it is his to edit.
 */
export function assertPlanBuildIsWhole(
  row: {
    direction: 'LONG' | 'SHORT' | null; symbol: string | null
    plan_sources: PlanSources | null; invalidation_kind: InvalidationKind | null; invalidation_level_scaled: number | null
  },
  ctx: z.RefinementCtx,
): void {
  if ((row.invalidation_kind === null) !== (row.invalidation_level_scaled === null)) {
    ctx.addIssue({ code: 'custom', path: ['invalidation_level_scaled'], message: 'an invalidation and its level are set together, or neither' })
  }
  const sources = row.plan_sources
  if (sources === null) return
  assertPlanSourcesHold(sources, ctx)
  if (sources.direction !== row.direction || sources.symbol !== row.symbol) {
    ctx.addIssue({ code: 'custom', path: ['plan_sources'], message: 'a derivation built for another side or symbol than the card' })
  }
}
