import type { Speed } from '../../../shared/schemas/stats-blocks.ts'
import { medianOf } from './arithmetic.ts'
import type { PlanRow } from './rows.ts'

/**
 * **Speed** (amendment E; PLAN-3 §4, DS §9 S6; D-907) — the median seconds from an analysis to the plan drawn from it, and
 * from a plan to its first send from the journal, over the range's plans that have each (`analysis_to_plan_s`,
 * `plan_to_send_s`, both frozen by PLAN-3). Clicks are not measured here: the e2e pins them. A negative span is no time
 * at all — a plan whose analysis link he re-pointed to one written after it — and is left out, never a negative median
 * (data-integrity-reviewer, m1).
 */
export function speedOf(plans: readonly PlanRow[]): Speed {
  const of = (seconds: readonly (number | null)[]) => {
    const known = seconds.filter((value): value is number => value !== null && value >= 0)
    return { median_s: medianOf(known), n: known.length }
  }
  return { analysis_to_plan: of(plans.map((plan) => plan.analysis_to_plan_s)), plan_to_send: of(plans.map((plan) => plan.plan_to_send_s)) }
}
