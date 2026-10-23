import { z } from 'zod'

const Count = z.int().nonnegative()

/**
 * **Where the day's entries came from** (EXEC-1 item 8, D-710; v10 of the day's facts, `day-facts.ts`) — over the same
 * trades `entry.n` counts, each leg its own fill: from a plan through the executor, by hand, or not known (the ledger
 * was not read, or the trade holds no MetaTrader position). «ورود از پلن: n از m · دستی: k» — the one figure he tracks
 * this week, target manual → 0 (spec §5). The three always add up to `entry.n`.
 */
export const EntrySourceFactSchema = z.strictObject({
  plan_n: Count,
  manual_n: Count,
  unknown_n: Count,
})
export type EntrySourceFact = z.infer<typeof EntrySourceFactSchema>

/**
 * **The day's plans the next morning decided** (PLAN-SWEEP item 3; v10) — of this day's plans, how many the sweep
 * withdrew and how many it marked missed, by his answer or his AUTO mode. A plan kept open is still open: not counted.
 */
export const SweepFactSchema = z.strictObject({
  withdrawn_n: Count,
  missed_n: Count,
})
export type SweepFact = z.infer<typeof SweepFactSchema>
