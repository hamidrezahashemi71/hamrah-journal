import { z } from 'zod'

import { MoodSchema } from './day-mood.ts'

const Count = z.int().nonnegative()
const Minutes = z.int().nonnegative()

/**
 * **What stood behind the day's entries, counted** (GREEN-1, D-658; v7 of the day's facts, `day-facts.ts`) — a one-day
 * tally of the trades' stamps (`shared/trade-stamps`), every count beside the `n` it is out of, never a rate.
 *
 * - `plan_age_median_min`: over the trades that had a plan (`plan_age_n` of them); for an even count, the lower of the
 *   two middle values — an integer, and never the reading in his favour. Null when no trade had a plan.
 * - `fast_or_no_plan_n`: trades whose plan was under 10 minutes old at the fill, or that had none.
 * - `after_loss_15_n`: trades opened at most 15 minutes after the broker day's last losing result.
 * - `first_entry_mood`: his mood at the day's first fill; null when none was set by then.
 */
export const EntryFactSchema = z.strictObject({
  n: Count,
  plan_age_median_min: Minutes.nullable(),
  plan_age_n: Count,
  fast_or_no_plan_n: Count,
  after_loss_15_n: Count,
  first_entry_mood: MoodSchema.nullable(),
})
export type EntryFact = z.infer<typeof EntryFactSchema>
