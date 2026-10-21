import type { EntryFact } from '../../../shared/schemas/day-review.ts'
import { tradeStamps, type TradeStamps } from '../../../shared/trade-stamps/stamps.ts'
import { isTrade, type DayReviewInput } from './input.ts'

/** A plan younger than this at the fill is a fast one (owner's brief: "plan_age < 10 min"). */
export const FAST_PLAN_MIN = 10
/** A fill at most this long after the day's last loss is counted as opened after it (owner's brief: "within 15 min"). */
export const AFTER_LOSS_MIN = 15

/**
 * **The day's entries, counted** (GREEN-1, D-658) — v7's `entry`, from the same stamps the cards show. Pure.
 *
 * Over the day's trades, each leg its own fill — the same cards `trades.rows` counts, so `n` is the same. A plan that
 * could not be dated before the fill (recorded after it) is no plan here: nothing was written before he entered.
 */
export function entryFacts(input: DayReviewInput): EntryFact {
  const all = tradeStamps(input.stamps)
  const trades = input.cards.filter(isTrade)
  const stamps = trades.map((card) => all.get(card.id) ?? null)
  const ages = stamps.flatMap((stamp) => (stamp === null || stamp.plan_age_min === null ? [] : [stamp.plan_age_min])).sort((a, b) => a - b)
  const first = [...trades].sort((a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at))[0]

  return {
    n: trades.length,
    plan_age_median_min: lowerMedian(ages),
    plan_age_n: ages.length,
    fast_or_no_plan_n: stamps.filter((stamp) => isFast(stamp)).length,
    after_loss_15_n: stamps.filter((stamp) => isAfterLoss(stamp)).length,
    first_entry_mood: first === undefined ? null : (all.get(first.id)?.entry_mood ?? null),
  }
}

// A trade with no stamps is counted in neither: a count never comes from an absence (`data-integrity-reviewer`).
const isFast = (stamp: TradeStamps | null): boolean => stamp !== null && (stamp.plan_age_min === null || stamp.plan_age_min < FAST_PLAN_MIN)
const isAfterLoss = (stamp: TradeStamps | null): boolean => stamp !== null && stamp.since_last_loss_min !== null && stamp.since_last_loss_min <= AFTER_LOSS_MIN

/** The middle value of a sorted list; of two middle values, the lower — never a half. Null for an empty list. */
export function lowerMedian(sorted: readonly number[]): number | null {
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? null
}
