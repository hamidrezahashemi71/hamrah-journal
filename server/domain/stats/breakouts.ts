import { BREAKOUT_DIMENSIONS, BUCKET_KEYS, bucketOf } from '../../../shared/breakout/buckets.ts'
import type { BreakoutCell, Breakouts } from '../../../shared/schemas/stats-blocks.ts'
import { amountOf, shareBp } from './arithmetic.ts'
import { wasTriggered, type BreakoutRow } from './breakout-rows.ts'
import type { ClosedTrade } from './cells.ts'

/**
 * **BRK-3 A, «پیش‌بینی بریک‌اوت» — was the breakout anticipatable before it happened** (the owner's BRK-3 brief; D-907).
 * Over every plan of the range BRK-2 has stamped, taken or not — the unbiased sample of his anticipation, independent of
 * his execution: per bucket of each BRK-1 figure (`shared/breakout/buckets.ts`, the same definitions BRK-STUDY-1 ports),
 * how many were triggered, how many FOLLOWED, and the money and R per trade of the closed trades recorded from them
 * (`from_plan_card_id`) — money first (R5). A bucket holding no triggered plan is not listed; «نامعلوم» (BRK-1 could not
 * read the figure) is its own bucket, after the rest. Nothing stored, no word of advice.
 */
export function breakoutsOf(stamped: readonly BreakoutRow[], closedFromPlan: ReadonlyMap<string, readonly ClosedTrade[]>): Breakouts {
  const triggered = stamped.filter(wasTriggered)
  const cells: BreakoutCell[] = BREAKOUT_DIMENSIONS.flatMap((dimension) => {
    const keys: readonly (string | null)[] = [...BUCKET_KEYS[dimension], null]
    return keys.flatMap((key) => {
      const plans = triggered.filter((row) => bucketOf(dimension, row) === key)
      if (plans.length === 0) return []
      const followed = plans.filter((row) => row.outcome === 'FOLLOWED').length
      const taken = plans.flatMap((row) => closedFromPlan.get(row.card_id) ?? []).map((trade) => trade.figure)
      return [{ dimension, key, triggered_n: plans.length, followed_n: followed, follow_bp: shareBp(followed, plans.length), taken: amountOf(taken) }]
    })
  })
  return { stamped_n: stamped.length, no_trigger_n: stamped.filter((row) => row.outcome === 'NO_TRIGGER').length, cells }
}
