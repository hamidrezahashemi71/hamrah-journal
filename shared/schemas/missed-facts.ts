import { z } from 'zod'

import { UtcInstantSchema } from './primitives.ts'

/**
 * **A `#plan` he marked «از دست رفت», and what it would have done** (GREEN-3 B, migration 0043, JOURNAL_REVIEW §5 G5).
 *
 * The plan's state stays derived (D-003): `missed_at` is the fact `missed` is derived from, as a `plan_closures` row is
 * for `closed`. The verdict is a reading of the broker day's M1 bars (`shared/hypo-outcome.ts`, D-684) — the verdict and
 * the bar that decided it, nothing else of the bars. Each rule below is one the table holds too (D-087).
 *
 * All three are the missed route's alone (`server/repository/plan-missed.ts`): absent from the create and the patch, and
 * from the repository's UPDATE, as ★ is (D-594). Not watched by the card's history: a press, not an edit.
 */

/** `hypo_outcome_is_known`. AMBIGUOUS is «نامعلوم» — two levels in one bar, never guessed. */
export const HYPO_OUTCOMES = ['TARGET', 'STOP', 'NEITHER', 'AMBIGUOUS'] as const
export const HypoOutcomeSchema = z.enum(HYPO_OUTCOMES)
export type HypoOutcome = z.infer<typeof HypoOutcomeSchema>

/** The three, in DDL order — the list `NEVER_UPDATED` and both request schemas leave out (D-087's two places). */
export const MISSED_COLUMNS = ['missed_at', 'hypo_outcome', 'hypo_at'] as const

/** As the row and a `#plan`'s payload declare them: null on everything written before 0043 (D-074). */
export const MISSED_PAYLOAD = {
  missed_at: UtcInstantSchema.nullable().default(null),
  hypo_outcome: HypoOutcomeSchema.nullable().default(null),
  hypo_at: UtcInstantSchema.nullable().default(null),
}

/**
 * **What a verdict was read from** — a missed plan's levels, side, symbol and time. One of them edited after the verdict
 * was kept makes it a reading of another plan: `updateCard` clears it, and the card asks again (`data-integrity-reviewer`, GREEN-3).
 */
export const VERDICT_INPUTS = ['symbol', 'direction', 'entry_price_scaled', 'stop_price_scaled', 'target_price_scaled', 'occurred_at'] as const

/** `hypo_only_on_a_missed_plan` and `hypo_at_goes_with_its_outcome`, as sentences. */
export function assertHypoIsWhole(
  row: { missed_at: string | null; hypo_outcome: HypoOutcome | null; hypo_at: string | null },
  ctx: z.RefinementCtx,
): void {
  if (row.hypo_outcome !== null && row.missed_at === null) {
    ctx.addIssue({ code: 'custom', path: ['hypo_outcome'], message: 'only a missed plan has a would-have outcome' })
  }
  if ((row.hypo_outcome === null) !== (row.hypo_at === null)) {
    ctx.addIssue({ code: 'custom', path: ['hypo_at'], message: 'a would-have outcome and the bar that decided it are set together, or neither' })
  }
}
