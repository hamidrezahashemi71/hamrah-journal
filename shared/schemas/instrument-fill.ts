import { z } from 'zod'

import {
  BrokerAccountNumberSchema,
  FilledTicketSchema,
  MinorAmountSchema,
  ScaledPriceSchema,
  VolumeLotsSchema,
} from './primitives.ts'

/**
 * **One executed fill, offered as proof of an instrument's multiplier** (day 20).
 *
 * ## Why this shape exists beside `BrokerSpecSchema`
 *
 * `BrokerSpec` is the broker *describing itself*, and on his terminal it describes itself
 * inconsistently: its tick pair derives 1000 where its contract size derives 10000, so D-259 refuses
 * it and goes on refusing it. This shape is the broker *having paid out*. Those are different kinds of
 * evidence, and the second one cannot be argued with — which is the only reason it is allowed to
 * confirm a figure the first one cannot.
 *
 * Every field is here because the arithmetic needs it or because a later reader needs it to find the
 * fill again. Nothing is here to be displayed for its own sake:
 *
 *     open, close, volume   the arithmetic — price distance x volume x the journal's multiplier
 *     profit                the answer to check that arithmetic against
 *     ticket                where in the terminal this fill is, so the claim can be re-checked
 *     login                 which account it happened on (`instruments` is global, a fill is not)
 *
 * **No direction, and that is deliberate.** What vouches for the multiplier is a magnitude: a BUY that
 * gained 5.26 and a SELL that lost 5.26 prove the same thing about what a price unit is worth, and
 * `profit_minor` already carries the sign. A direction field would be stored and never read.
 */
export const InstrumentFillSchema = z.strictObject({
  /**
   * The MetaTrader login this fill happened on. **Claimed by the caller and never trusted** — the
   * route asserts it against the terminal's own `account_info()` before anything is written
   * (`server/http/terminal.ts`, and §7's banner on preconditions that are believed rather than
   * asserted). It is in the payload at all so that the assertion has two sides to compare.
   */
  login: BrokerAccountNumberSchema,
  /**
   * `POSITION:<n>` or `DEAL:<n>` — D-233's namespaces, narrowed to the two that can have been filled.
   * `ORDER:<n>` is refused: a pending order has not executed, so it has paid out nothing and proves
   * nothing. The owner's evidence is `POSITION:385735537`.
   */
  ticket: FilledTicketSchema,
  /** Scaled by the instrument's own `price_scale`, like every price in `cards`. 4146.74 is `414674`. */
  open_price_scaled: ScaledPriceSchema,
  close_price_scaled: ScaledPriceSchema,
  /** Hundredths of a lot: his fill was 0.01, which is `1`. */
  volume_lots_hundredths: VolumeLotsSchema,
  /**
   * Account-currency minor units, **signed**, and never zero (the migration's CHECK says so too).
   *
   * **This is the position's profit, not the change in the balance.** On the owner's own fill they
   * differ: profit was 5.26 and the balance moved 5.12, the 0.14 being presumably commission. Taking
   * the balance delta would make the arithmetic disagree by exactly the commission and look like a
   * wrong multiplier.
   */
  profit_minor: MinorAmountSchema.refine((value) => value !== 0, 'a fill that paid nothing proves nothing'),
})

export type InstrumentFill = z.infer<typeof InstrumentFillSchema>
