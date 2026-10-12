import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { ScaledPriceSchema, VolumeLotsSchema } from './primitives.ts'

/**
 * **A `#result`'s exit, as its closing deal said it** — migration 0024, session EXIT-PRICE part 1 (D-458 …).
 *
 * Three columns, all MetaTrader's: the price the deal was filled at, the scale that integer is in, and why the
 * broker says the position closed. In a file of their own because `card.ts` sits nine lines under the ~250 rule.
 *
 * None of them is money, and none feeds the balance, P/L or R (`shown-only-stops.test.ts` holds that by name).
 *
 * **And, since 0028 (UX-5, D-498), a fourth: how much of the position that deal closed** — the deal's own volume, in
 * hundredths of a lot. A position closed in parts is one result per closing deal, and this is what tells a half from
 * the whole ("1.65 of 3.30"). The "of" is the trade's own volume, read on every read and stored nowhere.
 */

/**
 * **Why the position closed, in the journal's three words.** `STOP` and `TARGET` are the two the slippage is read
 * against; `OTHER` is every other reason MetaTrader has — a hand close, an expert, a stop-out. A null is none of
 * them: the reason was *not read* (an older connector, a result written before 0024), and is never shown as "other".
 */
export const ExitReasonSchema = z.enum(['STOP', 'TARGET', 'OTHER'])
export type ExitReason = z.infer<typeof ExitReasonSchema>

/** 0024's three and 0028's one — the list `NEVER_UPDATED` and both request schemas leave out (D-087's two places). */
export const EXIT_FACT_COLUMNS = ['exit_price_scaled', 'exit_price_scale', 'exit_reason', 'closed_volume_lots_hundredths'] as const

/**
 * `PriceScaleSchema`, so a scale `decimalsFor` would throw on is refused before it is stored — as for an instrument —
 * **and no larger than the largest the DDL lists** (`exit_price_scale_is_a_power_of_ten`, eight decimals). A CHECK
 * cannot loop, so 0024 writes the powers of ten out; without this bound the schema would accept a ninth that the
 * table refuses, and the two must agree in both directions (`data-integrity-reviewer`, N1).
 */
export const MAX_EXIT_PRICE_SCALE = 100_000_000
export const ExitPriceScaleSchema = PriceScaleSchema.max(MAX_EXIT_PRICE_SCALE)

/** **A `#result`'s exit, as its closing deal said it**, as the row declares it — 0024. MetaTrader's; never money. */
export const EXIT_FACT_PAYLOAD = {
  exit_price_scaled: ScaledPriceSchema.nullable().default(null),
  exit_price_scale: ExitPriceScaleSchema.nullable().default(null),
  exit_reason: ExitReasonSchema.nullable().default(null),
  closed_volume_lots_hundredths: VolumeLotsSchema.nullable().default(null),
}

/**
 * **MetaTrader's `DEAL_REASON_SL` and `DEAL_REASON_TP`**, the only two of its reasons the journal tells apart.
 * Measured on his terminal (HAMRAH_DAY_SYNC_SPEC Addendum A: "reason 4 (SL)", "5 (TP)").
 */
const DEAL_REASON_STOP = 4
const DEAL_REASON_TARGET = 5

/**
 * The deal's `reason` as the journal keeps it. **Absent is null, never `OTHER`**: an older connector does not send
 * it, and "not read" must stay distinguishable from "read, and it was neither" (D-405's rule: unknown is a state).
 */
export function exitReasonOf(reason: number | undefined): ExitReason | null {
  if (reason === undefined) return null
  if (reason === DEAL_REASON_STOP) return 'STOP'
  if (reason === DEAL_REASON_TARGET) return 'TARGET'
  return 'OTHER'
}

/**
 * **The exit price and its scale are set together** — `exit_price_has_its_scale` (0024), as a sentence.
 *
 * This is 0003's rule for the one price that cannot reach an instrument: a `#result` has no symbol, so the integer
 * carries the scale it was read at beside it (owner's ruling, D-458). One without the other is a number with no value.
 */
export function assertExitPriceHasItsScale(
  row: { exit_price_scaled: number | null; exit_price_scale: number | null; exit_reason: ExitReason | null; closed_volume_lots_hundredths: number | null; mt5_ticket: string | null },
  ctx: z.RefinementCtx,
): void {
  if ((row.exit_price_scaled === null) !== (row.exit_price_scale === null)) {
    ctx.addIssue({ code: 'custom', path: ['exit_price_scale'], message: 'an exit price and its scale are set together, or neither' })
  }
  // `exit_price_is_metatraders`, `exit_reason_is_metatraders` (0024) and `closed_volume_is_metatraders` (0028): a card
  // with no ticket was not read from a deal.
  if (row.mt5_ticket !== null) return
  for (const column of ['exit_price_scaled', 'exit_reason', 'closed_volume_lots_hundredths'] as const) {
    if (row[column] !== null) ctx.addIssue({ code: 'custom', path: [column], message: 'an exit fact is MetaTrader\'s: it needs the deal\'s ticket' })
  }
}
