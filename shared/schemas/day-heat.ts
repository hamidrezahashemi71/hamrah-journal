import { z } from 'zod'

import { LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { CountSchema } from './stats-figures.ts'
import { WinRateSchema } from './stats-layout.ts'

/**
 * **«نقشهٔ عملکرد» — a range of days, each with its result** (HEATMAP-1, D-1232): `GET /api/stats/accounts/:id/days?from&to`.
 * Computed on every read, stored nowhere. Each day is «کارنامهٔ روز»'s own count (`DayResultsSchema`), cut to what a cell
 * says; the range's sums are «آمار»'s own functions over the same trades.
 *
 * - `days` — only the days a card is filed on, in order; a day not named holds nothing.
 * - a day's `net_minor` — its closed trades' net, null when none closed; `pnl_minor` — what the cards filed on it did to
 *   the balance (D-205), and `pnl_bp` that over `start_minor` in basis points: **the cell's colour** (his ruling of
 *   2026-12-25). Null for a start that is no positive amount: no colour, never a guess. **0 is not flat**: the side is
 *   `pnl_minor`'s sign, the basis points only its strength.
 * - `best` / `worst` — the days of the highest and the lowest percent, compared exactly, the earliest of equals; `best` only above zero and
 *   `worst` only below it, so a range of losing days has no best day.
 */
export const HeatDaySchema = z.strictObject({
  day: LocalDaySchema,
  trades_n: CountSchema,
  wins_n: CountSchema,
  losses_n: CountSchema,
  net_minor: MinorAmountSchema.nullable(),
  start_minor: MinorAmountSchema,
  pnl_minor: MinorAmountSchema,
  pnl_bp: z.int().nullable(),
})
export type HeatDay = z.infer<typeof HeatDaySchema>

const EdgeDaySchema = z.strictObject({ day: LocalDaySchema, pnl_bp: z.int() })

export const DayHeatSchema = z.strictObject({
  from: LocalDaySchema,
  to: LocalDaySchema,
  currency: z.string(),
  days: z.array(HeatDaySchema),
  totals: z.strictObject({
    trades_n: CountSchema,
    wins_n: CountSchema,
    losses_n: CountSchema,
    win_rate: WinRateSchema,
    /** The closed trades' net over the range — «آمار»'s daily sum; null when none closed. */
    net_minor: MinorAmountSchema.nullable(),
  }),
  best: EdgeDaySchema.nullable(),
  worst: EdgeDaySchema.nullable(),
})
export type DayHeat = z.infer<typeof DayHeatSchema>
