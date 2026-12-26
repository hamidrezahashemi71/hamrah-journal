import type { HypoPlan } from './hypo-outcome.ts'
import type { HypoOutcome } from './schemas/missed-facts.ts'

/**
 * **The R a missed `#plan` would have made — hypothetical, never a trade's** (PLAY-1A item 1.4, D-994). Pure.
 *
 * GREEN-3's verdict (`hypoOutcomeOf`) says only which of the plan's two levels the broker day's M1 bars reached first,
 * after its entry. Read in R against the plan's OWN prices:
 *
 * - **TARGET** → + |target − entry| ÷ |entry − stop| — the R:R the plan itself planned;
 * - **STOP** → −1, exactly;
 * - **NEITHER** → unknown: the bars cannot tell a plan never filled from one filled that touched neither level by the
 *   day's end, and neither is a result in R;
 * - **AMBIGUOUS**, or no verdict yet → unknown.
 *
 * - **TARGET on a two-target plan** → unknown (PLAN-PARTS-2, D-1244): the verdict names the first target only, and what the second
 *   half did after it was never read. Its R lies between the first half's and the whole plan's, so no figure is given. STOP is −1
 *   on both halves: the bars reached the stop before either target.
 *
 * Unknown is null — never 0, never dropped by the caller without being counted. Hundredths, rounded half away from
 * zero, in integers: prices are scaled integers and nothing here is money (no lot, no balance), so a missed plan never
 * carries a dollar figure. Levels not on the sides a plan puts them (LONG stop < entry < target) give none: the verdict
 * was cleared by any edit of them (`VERDICT_INPUTS`), so such a pair is a defect, not a result.
 */
const HUNDREDTHS = 100

/** The verdict's own levels, and the second target: whether the plan is two halves. */
export type HypoRPlan = HypoPlan & { readonly target2_price_scaled: number | null }

export function hypoRHundredths(plan: HypoRPlan, outcome: HypoOutcome | null): number | null {
  if (outcome === 'STOP') return ordered(plan) === null ? null : -HUNDREDTHS
  if (outcome !== 'TARGET' || plan.target2_price_scaled !== null) return null
  const levels = ordered(plan)
  if (levels === null) return null
  const reward = Math.abs(levels.target - levels.entry)
  const risk = Math.abs(levels.entry - levels.stop)
  const doubled = reward * HUNDREDTHS * 2
  if (!Number.isSafeInteger(doubled + risk)) throw new Error(`a reward of ${String(reward)} is past exact arithmetic`)
  // reward × 100 ÷ risk, to the nearest hundredth, a half up — the figure is positive, so "up" is away from zero.
  return Math.floor((doubled + risk) / (2 * risk))
}

function ordered(plan: HypoPlan): { entry: number; stop: number; target: number } | null {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target } = plan
  if (direction === null || entry === null || stop === null || target === null) return null
  const fine = direction === 'LONG' ? stop < entry && entry < target : target < entry && entry < stop
  return fine ? { entry, stop, target } : null
}
