import { z } from 'zod'

import { PriceScaleSchema } from './instrument.ts'
import { CurrencySchema, DirectionSchema, ScaledPriceSchema, VolumeLotsSchema } from './primitives.ts'

/**
 * **What the MetaTrader connector says, as the journal reads it** (day 16). Read-only and wired to nothing:
 * `client/features/terminal/` displays it, and no card is filled from it yet.
 *
 * Every number is an integer on the way in (`PHASE2_MT5_FILL_SPEC.md` §6): a float that reaches a display is a
 * float that will reach a column. No money and no timestamp cross yet, so neither has a field — the broker
 * clock (§5) is met the day a time is first read.
 */

/**
 * **The three MetaTrader objects that have a ticket**, in the order they occur in a trade's life.
 *
 * The namespace comes from the MT5 function the value came from — `orders_get` → `ORDER`,
 * `positions_get` → `POSITION`, `history_deals_get` → `DEAL` — and is never inferred from the card that
 * holds it (D-233). Written down once here because three things read it: the ticket's own shape below,
 * the registry's `filledFromTerminal` (which kind a row of each namespace opens), and migration 0008's
 * CHECK, which is this list spelled in SQL.
 */
export const TICKET_NAMESPACES = ['ORDER', 'POSITION', 'DEAL'] as const

export type TicketNamespace = (typeof TICKET_NAMESPACES)[number]

/**
 * `ORDER:<n>`, `POSITION:<n>`, `DEAL:<n>` — the namespace comes from the MT5 function the value came from, at
 * the connector (D-233, D-235). Shown in this form from the first moment it is visible, so nobody reasons
 * about a bare number. Today the connector produces the first two; which prefix a row may carry is the row
 * schema's business below.
 *
 * The alternation is built from `TICKET_NAMESPACES` rather than written out, so the list and the shape
 * cannot drift — the same arrangement as `CARD_KIND_IDS` and `CardKindIdSchema`.
 */
export const TicketSchema = z
  .string()
  .regex(new RegExp(`^(${TICKET_NAMESPACES.join('|')}):[1-9][0-9]*$`), 'expected ORDER:<n>, POSITION:<n> or DEAL:<n>')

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

export type Ticket = z.infer<typeof TicketSchema>
export type TerminalOrder = z.infer<typeof TerminalOrderSchema>
export type TerminalPosition = z.infer<typeof TerminalPositionSchema>
export type TerminalSnapshot = z.infer<typeof TerminalSnapshotSchema>
export type TerminalReading = z.infer<typeof TerminalReadingSchema>
