import { z } from 'zod'

import { ScaledPriceSchema } from './primitives.ts'

/**
 * **How far a closed `#trade` went for him and against him** — migration 0026, session EXIT-PRICE part 2 (D-474 …).
 *
 * Four columns, all MetaTrader's: the most favourable and the most adverse price **level** the position saw, the
 * volume-weighted average price it was closed at, and the bars the two extremes were read from. In a file of their
 * own because `card.ts` sits on the ~250 rule.
 *
 * **Levels, not moves, and no R.** The entry and "stop when set" are his to correct, so anything measured from them is
 * derived on every read (`shared/excursion.ts`) and stored nowhere. None of the four is money, and none feeds the
 * balance, P/L or R (`shown-only-stops.test.ts` holds that by name).
 */

/** The bars the extremes were read from. One value today; a second is a migration and a ruling, not a parameter. */
export const ExcursionTimeframeSchema = z.enum(['M1'])
export type ExcursionTimeframe = z.infer<typeof ExcursionTimeframeSchema>
export const EXCURSION_TIMEFRAME: ExcursionTimeframe = 'M1'

/** The four, in DDL order — the list `NEVER_UPDATED` and both request schemas leave out (D-087's two places). */
export const EXCURSION_COLUMNS = ['mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe'] as const

/** As the row and a `#trade`'s payload both declare them: null on everything written before 0026 (D-074). */
export const EXCURSION_PAYLOAD = {
  mfe_price_scaled: ScaledPriceSchema.nullable().default(null),
  mae_price_scaled: ScaledPriceSchema.nullable().default(null),
  avg_exit_price_scaled: ScaledPriceSchema.nullable().default(null),
  excursion_timeframe: ExcursionTimeframeSchema.nullable().default(null),
}

/** What the fill writes: all four, together — and nothing else, so a caller cannot ride another column in. */
export const ExcursionFactsSchema = z.strictObject({
  mfe_price_scaled: ScaledPriceSchema,
  mae_price_scaled: ScaledPriceSchema,
  avg_exit_price_scaled: ScaledPriceSchema,
  excursion_timeframe: ExcursionTimeframeSchema,
})
export type ExcursionFacts = z.infer<typeof ExcursionFactsSchema>

/**
 * **All four or none, and only beside a ticket and a symbol** — 0026's `excursion_has_both_extremes`,
 * `excursion_has_its_average_exit`, `excursion_has_its_timeframe`, `excursion_is_metatraders` and
 * `excursion_has_its_symbol`, as sentences.
 */
export function assertExcursionIsWhole(
  row: Record<(typeof EXCURSION_COLUMNS)[number], unknown> & { mt5_ticket: string | null; symbol: string | null },
  ctx: z.RefinementCtx,
): void {
  const held = EXCURSION_COLUMNS.filter((column) => row[column] !== null)
  if (held.length === 0) return
  if (held.length !== EXCURSION_COLUMNS.length) {
    ctx.addIssue({ code: 'custom', path: ['mfe_price_scaled'], message: 'a trade\'s two extremes, its average exit and their timeframe are set together, or none is' })
  }
  if (row.mt5_ticket === null) {
    ctx.addIssue({ code: 'custom', path: ['mfe_price_scaled'], message: 'an excursion is MetaTrader\'s: it needs the deal\'s ticket' })
  }
  if (row.symbol === null) {
    ctx.addIssue({ code: 'custom', path: ['mfe_price_scaled'], message: 'an excursion is a price: it needs the trade\'s symbol' })
  }
}
