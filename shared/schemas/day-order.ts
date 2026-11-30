import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { DirectionSchema, ScaledPriceSchema, TicketSchema, VolumeLotsSchema } from './primitives.ts'

/**
 * **Every order of the read window, as the day sync reads it** (day 23A, HAMRAH_DAY_SYNC_SPEC §3).
 *
 * The fields are the nine the owner ruled in on 2026-10-08 (`state`, `type`, `time_setup`, `time_done`,
 * `position_id`, `volume_initial`, `price_open`, `sl`, `tp`) — eleven since his ruling of 2026-11-25 (`magic`,
 * `comment`, D-1101) — under the names `connector-guard.test.ts` measured before the connector wrote them —
 * `placed_type` rather than `order_type`, because R5 refuses a string holding `order_`.
 *
 * **What it does not say is who decides what.** Which local day an order belongs to is the journal's,
 * from the clock it measured (D-279), so the stamps cross as the broker's own whole seconds. What an
 * order becomes — a `#plan` for a pending order, nothing for a market order (owner's ruling R-c) — is
 * the registry's, never this shape's.
 */

const BrokerSymbolSchema = z.string().min(1).max(32)

/** MetaTrader's ENUM_ORDER_TYPE, all nine as words. Which become a `#plan` is decided elsewhere. */
export const PlacedTypeSchema = z.enum([
  'BUY', 'SELL', 'BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP', 'BUY_STOP_LIMIT', 'SELL_STOP_LIMIT', 'CLOSE_BY',
])

/** MetaTrader's ENUM_ORDER_STATE, all ten as words — the broker's own record of how an order ended. */
export const OrderStateSchema = z.enum([
  'STARTED', 'PLACED', 'CANCELED', 'PARTIAL', 'FILLED', 'REJECTED', 'EXPIRED',
  'REQUEST_ADD', 'REQUEST_MODIFY', 'REQUEST_CANCEL',
])

export const DayOrderSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('ORDER:'), 'an order carries an ORDER: ticket'),
  symbol: BrokerSymbolSchema,
  placed_type: PlacedTypeSchema,
  /** Null only for CLOSE_BY, which opens nothing. */
  direction: DirectionSchema.nullable(),
  state: OrderStateSchema,
  setup_unix: z.int().positive(),
  /** Null while the order is still active: MetaTrader's 0 means "not done yet". */
  done_unix: z.int().positive().nullable(),
  /** Null when the order opened no position (a cancelled pending order). */
  position_id: z.int().positive().nullable(),
  volume_lots_hundredths: VolumeLotsSchema,
  price_scale: PriceScaleSchema,
  /** Null for a market order (it named no price) and for a stop-limit (`price_stoplimit` is not read). */
  entry_scaled: ScaledPriceSchema.nullable(),
  stop_scaled: ScaledPriceSchema.nullable(),
  target_scaled: ScaledPriceSchema.nullable(),
  /**
   * **The executor's mark** — two more fields by his ruling of 2026-11-25 15:48 (EXEC-SENT-1, Q1 = A; D-1101, amending
   * D-316): the EA writes its magic and `H#<id>` on every order it places. **Absent, not empty, from a connector before
   * it** (and the simulator's terminal): then nothing may be judged by the mark. A magic is null when it is above
   * 2^53 − 1, which JSON cannot carry exactly — never the executor's. Read by the settle rules (`shared/executor/settle.ts`).
   */
  magic: z.int().nonnegative().nullable().optional(),
  comment: z.string().max(64).optional(),
})

/**
 * An order refused row by row, never priced: its symbol the terminal could not describe, or a value that would
 * not convert exactly (an unknown type or state, a price finer than its digits). One odd order never fails the
 * read beside it (`data-integrity-reviewer`, 23A-1); `detail` is the converter's own sentence, empty for a symbol.
 */
export const DayOrderRefusalSchema = z.strictObject({
  ticket: TicketSchema,
  symbol: z.string().max(32),
  reason: z.enum(['symbol-unreadable', 'unconvertible']),
  detail: z.string(),
})

/**
 * **A deals read's orders, as the executor judges the mark on them** (EXEC-SENT-1, D-1102): whose they are, the orders, how
 * many the connector refused, and `connected` — null when the connector did not say (one before D-1101). Handed on by the
 * guard beside the deals (`JudgedDay.ordersRead`); core holds the shape, the module judges it.
 */
export interface OrdersRead {
  /** The login MetaTrader was on when it read them (D-1103): an account bound to another since is not judged by it. */
  readonly login: number
  readonly orders: readonly DayOrder[]
  readonly refused: number
  readonly connected: boolean | null
}

export type PlacedType = z.infer<typeof PlacedTypeSchema>
export type OrderState = z.infer<typeof OrderStateSchema>
export type DayOrder = z.infer<typeof DayOrderSchema>
export type DayOrderRefusal = z.infer<typeof DayOrderRefusalSchema>
