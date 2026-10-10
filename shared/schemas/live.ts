import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { BrokerAccountNumberSchema, CurrencySchema, DirectionSchema, MinorAmountSchema, ScaledPriceSchema, TicketSchema, VolumeLotsSchema } from './primitives.ts'

/**
 * **What the terminal holds right now, as the live guard reads it** (5L-A; the connector's `GET /live`, D-387).
 *
 * A shape of its own rather than more fields on the snapshot: `TerminalSnapshotSchema` is strict, so a field added
 * there would make an older server call a newer connector's whole answer unreadable. An older connector answers 404
 * here instead, which is "not read". **No new MetaTrader function**: `account_info` and `positions_get` already
 * return every figure below; the snapshot simply never passed them on.
 *
 * `equity_minor` is the account's balance with every open position's floating profit and swap in it — the figure a
 * daily loss "including floating P/L" is measured from. Read and compared, never stored (D-003).
 */
export const LivePositionSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('POSITION:'), 'an open position carries a POSITION: ticket'),
  symbol: z.string().min(1).max(32),
  direction: DirectionSchema,
  volume_lots_hundredths: VolumeLotsSchema,
  price_scale: PriceScaleSchema,
  entry_scaled: ScaledPriceSchema,
  /** Null while no stop is set: MetaTrader reports 0.0, and absent is what that means. */
  stop_scaled: ScaledPriceSchema.nullable(),
  target_scaled: ScaledPriceSchema.nullable(),
  /** Floating, signed, and zero is a real answer. */
  profit_minor: MinorAmountSchema,
  swap_minor: MinorAmountSchema,
  /** When it was opened: whole seconds on the BROKER's clock, verbatim. */
  opened_broker_time_unix: z.int().positive(),
})

export const LiveSnapshotSchema = z.strictObject({
  account: z.strictObject({
    number: BrokerAccountNumberSchema,
    currency: CurrencySchema,
    balance_minor: MinorAmountSchema,
    equity_minor: MinorAmountSchema,
  }),
  positions: z.array(LivePositionSchema),
})

/** The terminal reading's states, plus the one an older connector gives: it has no such route. */
export const LiveReadingSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('absent'), reason: z.enum(['connector', 'terminal', 'route']) }),
  z.strictObject({ state: z.literal('unreadable'), detail: z.string() }),
  z.strictObject({ state: z.literal('present'), snapshot: LiveSnapshotSchema }),
])

export type LivePosition = z.infer<typeof LivePositionSchema>
export type LiveSnapshot = z.infer<typeof LiveSnapshotSchema>
export type LiveReading = z.infer<typeof LiveReadingSchema>
