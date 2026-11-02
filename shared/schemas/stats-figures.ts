import { z } from 'zod'

import { MinorAmountSchema } from './primitives.ts'

/**
 * **The statistics' figures — what every block is made of** (STATS-1A, D-896; shared with STATS-1B's blocks, so the
 * report and its blocks hold one definition). Dollars lead, R follows (RESEARCH_RULES R5): an R exists only as the
 * `r_hundredths` of a `MoneyR`, beside the net it was measured from, over the same trades.
 */
export const STATS_MIN_N = 5

export const CountSchema = z.int().nonnegative()

/** Money and its R over the same trades: `r_hundredths` sums the `r_n` of them that had a stop; null when none had. */
export const MoneyRSchema = z.strictObject({ net_minor: MinorAmountSchema, r_hundredths: z.int().nullable(), r_n: CountSchema })
export type MoneyR = z.infer<typeof MoneyRSchema>

/** A group of closed trades: how many, their sum, and the mean per trade (rounded half away from zero; null with none). */
export const AmountSchema = z.strictObject({ n: CountSchema, sum: MoneyRSchema, per_trade: MoneyRSchema.nullable() })
export type Amount = z.infer<typeof AmountSchema>
