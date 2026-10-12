import { z } from 'zod'

import { TicketSchema } from './primitives.ts'

/**
 * **A deal refused by its own ticket, never priced** (2026-10-13, D-518) — what `DayOrderRefusalSchema` is for an order.
 * A value of it would not convert (a volume off the hundredth, a price finer than its digits, an entry the connector
 * does not know); `detail` is the converter's own sentence. One odd deal no longer fails the read beside it.
 *
 * **`position_id` is what the journal acts on**: everything else that position did is held back with it
 * (`shared/refused-deals.ts`). Zero is allowed — MetaTrader's "no position" — and matches no deal.
 */
export const DealRefusalSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('DEAL:'), 'a refused deal carries a DEAL: ticket'),
  symbol: z.string().max(32),
  position_id: z.int().nonnegative(),
  /** Its broker stamp, verbatim: a refused deal is still a trade when "before the first trade" is asked (`opening-deposits.ts`). */
  broker_time_unix: z.int().nonnegative(),
  detail: z.string(),
})

export type DealRefusal = z.infer<typeof DealRefusalSchema>
