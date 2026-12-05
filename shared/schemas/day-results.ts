import { z } from 'zod'

import { LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { AmountSchema, CountSchema, MoneyRSchema } from './stats-figures.ts'
import { TradeLineSchema } from './stats-layout.ts'

/**
 * **«کارنامهٔ روز» — one journal day's results** (DAY-STATS-1 C1, D-1155), as «آمار» counts them: `GET
 * /api/stats/accounts/:id/days/:day`. Computed on every read, stored nowhere; the report's rules hold — an R only beside
 * its money (R5: the net, each side's `Amount`, the best trade's whole figure), absence null and never 0.
 *
 * - `trades` — the day's #trade cards, open or closed; `ideas_n` its pyramids (a leg of one pyramid is not a new idea).
 * - `closed` — those closed («آمار»'s reading: any settling card closes one): wins (net > 0), losses (net < 0), `flat_n`
 *   (net exactly 0); `net` the daily chart's pair, null when none closed.
 * - `adherence` — his «طبق پلن» on the closed ones; unanswered is never «نه».
 * - `best` — the closed trade with the highest R (ties: the earliest fill, then the id); null when none has an R.
 * - `balance` — the day's start and end, its P/L by the cards filed under it (D-205) and that P/L in basis points of the
 *   start (null for a start ≤ 0); `moved_otherwise` when the balance's change differs from the day's closed trades' net,
 *   either way. Null with no card filed that day.
 */
export const DayResultsSchema = z.strictObject({
  day: LocalDaySchema,
  currency: z.string(),
  trades: z.strictObject({ n: CountSchema, open_n: CountSchema, ideas_n: CountSchema }),
  closed: z.strictObject({ n: CountSchema, wins: AmountSchema, losses: AmountSchema, flat_n: CountSchema, net: MoneyRSchema.nullable() }),
  adherence: z.strictObject({ yes: CountSchema, partly: CountSchema, no: CountSchema, unanswered: CountSchema }),
  best: TradeLineSchema.pick({ card_id: true, occurred_at: true, figure: true, direction: true, symbol: true }).nullable(),
  balance: z.strictObject({
    start_minor: MinorAmountSchema,
    end_minor: MinorAmountSchema,
    pnl_minor: MinorAmountSchema,
    pnl_bp: z.int().nullable(),
    moved_otherwise: z.boolean(),
  }).nullable(),
})
export type DayResults = z.infer<typeof DayResultsSchema>
