import type { SetupFamily } from '../schemas/plan-sources.ts'
import type { At1rAction, InvalidationKind, Leg2Condition, PlanRules } from '../schemas/plan-rules.ts'

/**
 * **The if-then rules a built #plan is written with** (PLAN-3 item 3, D-838) — by setup type, from the checklist and
 * the playbook, derived and stored once; SIG-A evaluates them later. Pure.
 *
 *   BLSH   an M5 close beyond the structure invalidates · at 1R «سربه‌سر» · no second leg
 *   TREND  an M5 close beyond the structure invalidates · at 1R «سربه‌سر» · a second leg only on a fresh M5 signal
 *          in direction, with the first at break-even (Addendum B, B6) — Hougaard's pyramid
 *   SP2L   any trade beyond the structure invalidates (checklist v2 §12 «کف پایین‌تر از کف بیس») · at 1R a partial and
 *          break-even (§17, the winners W1–W4, W7) · no pyramid leg (E2 is its own entry)
 *
 * Out by his day's end — R7's «تا» — when he has set one.
 */
const BY_FAMILY: Readonly<Record<SetupFamily, { readonly invalidation: InvalidationKind; readonly at1r: At1rAction; readonly leg2: Leg2Condition }>> = {
  BLSH: { invalidation: 'M5_CLOSE_BEYOND', at1r: 'BREAKEVEN', leg2: 'NONE' },
  TREND: { invalidation: 'M5_CLOSE_BEYOND', at1r: 'BREAKEVEN', leg2: 'FRESH_M5_SIGNAL' },
  SP2L: { invalidation: 'TRADES_BEYOND', at1r: 'PARTIAL_BREAKEVEN', leg2: 'NONE' },
}

export function rulesOf(family: SetupFamily, structureScaled: number | null, exitByMinute: number | null): PlanRules {
  const rules = BY_FAMILY[family]
  return {
    invalidation_kind: structureScaled === null ? null : rules.invalidation,
    invalidation_level_scaled: structureScaled,
    at_1r_action: rules.at1r,
    leg2_condition: rules.leg2,
    exit_by_minute: exitByMinute,
  }
}
