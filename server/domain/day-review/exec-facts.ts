import type { EntrySourceFact, SweepFact } from '../../../shared/schemas/exec-fact.ts'
import { tradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { isTrade, type DayReviewInput } from './input.ts'

/**
 * **v10's two figures** (EXEC-1 item 8, PLAN-SWEEP item 3; D-710) — pure, from what the review input already read.
 *
 * - `entries`: over the day's trades — the same cards `entry.n` counts — each by its stamp's `entry_source`. A trade
 *   with no stamp, or a source not known, is `unknown`: a count never comes from an absence (GREEN-1's rule).
 * - `sweep`: of the day's plans, the ones the next morning's sweep withdrew or marked missed.
 */
export function entrySourceFacts(input: DayReviewInput): EntrySourceFact {
  const stamps = tradeStamps(input.stamps)
  const sources = input.cards.filter(isTrade).map((card) => stamps.get(card.id)?.entry_source ?? null)
  return {
    plan_n: sources.filter((source) => source === 'PLAN_EXECUTOR').length,
    manual_n: sources.filter((source) => source === 'MANUAL').length,
    unknown_n: sources.filter((source) => source === null).length,
  }
}

export function sweepFacts(input: DayReviewInput): SweepFact {
  const plans = new Set(input.cards.map((card) => card.id))
  const sweeps = (input.sweeps ?? []).filter((sweep) => plans.has(sweep.card_id))
  return {
    withdrawn_n: sweeps.filter((sweep) => sweep.choice === 'WITHDRAWN').length,
    missed_n: sweeps.filter((sweep) => sweep.choice === 'MISSED').length,
  }
}
