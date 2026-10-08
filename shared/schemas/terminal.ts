import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { CurrencySchema, DirectionSchema, MinorAmountSchema, ScaledPriceSchema, TicketSchema, VolumeLotsSchema, type TicketNamespace } from './primitives.ts'

/**
 * **What the MetaTrader connector says, as the journal reads it** (day 16). Read-only and wired to nothing:
 * `client/features/terminal/` displays it, and no card is filled from it yet.
 *
 * Every number is an integer on the way in (`PHASE2_MT5_FILL_SPEC.md` §6): a float that reaches a display is a
 * float that will reach a column. No money and no timestamp cross yet, so neither has a field — the broker
 * clock (§5) is met the day a time is first read.
 */

/**
 * **The ticket and its namespaces now live in `primitives.ts`** and are re-exported here, where every
 * caller already looks for them.
 *
 * They moved because a fourth thing reads them (day 20): `instruments` stores the ticket of the fill
 * that confirmed its figures, so `instrument.ts` needs the shape — and `instrument.ts` is upstream of
 * this module, which imports `PriceScaleSchema` from it. Keeping the definition here would have made
 * that a cycle, and spelling the namespaces a second time is the one thing D-233's note forbids.
 */
export { TICKET_NAMESPACES, TicketSchema, type Ticket, type TicketNamespace } from './primitives.ts'

/**
 * **Which half of a position a MetaTrader row stands for** (day 23B-1c). A namespace alone no longer names the
 * kind it fills: a `DEAL:` row is the opening of a position (a `#trade`) or the closing of one (a `#result`).
 * The registry pairs the two (`filledFromTerminal`), and `kindFilledFrom` asks for both, so no caller can mean
 * "a deal" without saying which.
 */
/**
 * `balance` (23B-4): a deposit or a withdrawal — a `DEAL:` row on neither side of any position, which the connector
 * already reads apart from the trading deals (`balance_deals`).
 */
export type TerminalSide = 'opening' | 'closing' | 'balance'

/** One MetaTrader object a kind is filled from: its namespace and the side of the position it stands for. */
export interface TerminalSource {
  readonly namespace: TicketNamespace
  readonly side: TerminalSide
}

export const PendingTypeSchema = z.enum([
  'BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP', 'BUY_STOP_LIMIT', 'SELL_STOP_LIMIT',
])

/** A symbol as the broker names it — not `SymbolSchema`, which is the journal's own, stricter spelling. */
const BrokerSymbolSchema = z.string().min(1).max(32)

const positionFields = {
  symbol: BrokerSymbolSchema,
  direction: DirectionSchema,
  volume_lots_hundredths: VolumeLotsSchema,
  price_scale: PriceScaleSchema,
  entry_scaled: ScaledPriceSchema,
  stop_scaled: ScaledPriceSchema.nullable(),
  target_scaled: ScaledPriceSchema.nullable(),
}

export const TerminalOrderSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('ORDER:'), 'a pending order carries an ORDER: ticket'),
  pending_type: PendingTypeSchema,
  /** The price that arms a stop-limit order; its entry is the limit. Null for every other type. */
  trigger_scaled: ScaledPriceSchema.nullable(),
  ...positionFields,
})

export const TerminalPositionSchema = z.strictObject({
  ticket: TicketSchema.refine((ticket) => ticket.startsWith('POSITION:'), 'an open position carries a POSITION: ticket'),
  ...positionFields,
})

export const TerminalSnapshotSchema = z.strictObject({
  terminal: z.strictObject({ name: z.string(), build: z.int().nonnegative(), connected: z.boolean() }),
  account: z.strictObject({
    number: z.int().positive(),
    company: z.string(),
    server: z.string(),
    currency: CurrencySchema,
    /** The terminal's own account type — not the journal account's `account_type`, which is a different fact (D-238). */
    trade_mode: z.enum(['DEMO', 'CONTEST', 'REAL']),
    /** `account_info()`'s BALANCE, not equity (day 23B-2): what the reconciliation badge compares, never stored (D-003). */
    balance_minor: MinorAmountSchema,
  }),
  orders: z.array(TerminalOrderSchema),
  positions: z.array(TerminalPositionSchema),
})

/**
 * **Three states, and absence is not an error** (`PHASE2_MT5_FILL_SPEC.md` §9).
 *
 * - `absent` — no connector answered (`connector`), or it answered that there is no terminal to read
 *   (`terminal`). A normal state; most people who install this app have neither.
 * - `unreadable` — something answered, and not in this shape. That is a defect somewhere, and it is kept
 *   apart from absence so it is never shown as "MetaTrader isn't running" (D-241).
 * - `present` — the snapshot.
 */
export const TerminalReadingSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('absent'), reason: z.enum(['connector', 'terminal']) }),
  z.strictObject({ state: z.literal('unreadable'), detail: z.string() }),
  z.strictObject({ state: z.literal('present'), snapshot: TerminalSnapshotSchema }),
])

export type TerminalOrder = z.infer<typeof TerminalOrderSchema>
export type TerminalPosition = z.infer<typeof TerminalPositionSchema>
export type TerminalSnapshot = z.infer<typeof TerminalSnapshotSchema>
export type TerminalReading = z.infer<typeof TerminalReadingSchema>
