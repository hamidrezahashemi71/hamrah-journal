import { z } from 'zod'

import { oneRFrom } from '../plan-build/formulas.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Direction } from './primitives.ts'
import { UtcInstantSchema } from './primitives.ts'

/**
 * **A #plan's two marks of UX-8** (migration 0068, D-978), beside 0065's «نمایش روی چارت»:
 *
 * - **`triggered_at`** — when he pressed «تریگر زد» on a plan made from a prep level (A2). Whether a plan still waits
 *   for it is derived (D-003): made from a prep run's card, and this null. His press, not an edit — out of the create,
 *   the patch and the repository's UPDATE, as «از دست رفت» is (`server/repository/plan-trigger.ts` is its one writer).
 * - **`target_rule`** — `AUTO_1R` when the target is the plan form's 1R price, `2·entry − stop`, and nothing he typed
 *   (A3; his ruling of 2026-11-10 15:49 supersedes D-835 for the form). In the create and the patch, written by the form;
 *   held to its arithmetic here, by the repository, and by the table's CHECK (D-087).
 */
export const PLAN_MARK_COLUMNS = ['trigger_required', 'triggered_at', 'target_rule'] as const

export const TARGET_RULES = ['AUTO_1R'] as const
export const TargetRuleSchema = z.enum(TARGET_RULES)
export type TargetRule = z.infer<typeof TargetRuleSchema>

/**
 * As the row and a #plan's payload declare them: null on everything written before 0068. `trigger_required` is 1 on a
 * plan made from a prep level — written once, at its create, never derived from the link it was drawn from, which can
 * move (data-integrity-reviewer, UX-8 M1/M2); in the create, never in the patch.
 */
export const PLAN_MARKS_PAYLOAD = {
  trigger_required: z.literal(1).nullable().default(null),
  triggered_at: UtcInstantSchema.nullable().default(null),
  target_rule: TargetRuleSchema.nullable().default(null),
}

/** **The 2R price**, shown under the target box and never stored — the next step of `oneRFrom` (the 1R price). */
export const twoRTargetOf = (entryScaled: number, stopScaled: number): number => 3 * entryScaled - 2 * stopScaled

/** The stop is on the losing side of the entry for the plan's direction — the only side a 1R target follows. */
export function stopOnLosingSide(direction: Direction | null, entryScaled: number | null, stopScaled: number | null): boolean {
  if (direction === null || entryScaled === null || stopScaled === null) return false
  return direction === 'LONG' ? stopScaled < entryScaled : stopScaled > entryScaled
}

/** Whether a target IS the 1R price of its plan's entry and stop — `auto_1r_target_is_one_r`, as a predicate. */
export function holdsOneR(row: { direction: Direction | null; entry_price_scaled: number | null; stop_price_scaled: number | null; target_price_scaled: number | null }): boolean {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target } = row
  return stopOnLosingSide(direction, entry, stop) && entry !== null && stop !== null && target === oneRFrom(entry, stop)
}

interface Marked {
  readonly kind: CardKindId
  readonly show_on_chart: 0 | 1
  readonly trigger_required: 1 | null
  readonly triggered_at: string | null
  readonly target_rule: TargetRule | null
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
}

/**
 * **A #plan's marks hold** — the table's CHECKs as sentences. «نمایش روی چارت» only where a trade is recorded from (a
 * #plan, by the registry, read by the caller — 0065's `show_on_chart_only_on_a_plan`, D-961; an import of the registry
 * here would be a cycle through the plan kind); `AUTO_1R` only on a target that is the 1R
 * price of its entry and its stop on the losing side (0068's `auto_1r_target_is_one_r`). Which kinds carry the marks at
 * all is the plan payload's, judged by `CardSchema` with every kind-conditional column.
 */
export function assertPlanMarks(row: Marked, ctx: z.RefinementCtx, recordedFrom: boolean): void {
  if (row.show_on_chart === 1 && !recordedFrom) ctx.addIssue({ code: 'custom', path: ['show_on_chart'], message: `a ${row.kind} card is not drawn on the chart` })
  if (row.triggered_at !== null && row.trigger_required !== 1) ctx.addIssue({ code: 'custom', path: ['triggered_at'], message: 'only a plan made from a prep level is stamped «تریگر زد»' })
  if (row.target_rule === 'AUTO_1R' && !holdsOneR(row)) {
    ctx.addIssue({ code: 'custom', path: ['target_rule'], message: 'an automatic 1R target is twice the entry less the stop, with the stop on the losing side' })
  }
}
