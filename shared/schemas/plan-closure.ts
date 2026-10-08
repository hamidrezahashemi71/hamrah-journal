import { z } from 'zod'

import { BrokerTimeSchema, IdSchema, IsoInstantSchema, TicketSchema } from './primitives.ts'

/**
 * **A plan closed, with its evidence** (`plan_closures`, migration 0015; day 23B-5, HAMRAH_DAY_SYNC_SPEC §6, D-359).
 *
 * Not a status: a plan is open while no trade is recorded from it **and no closure holds it**, derived by a join. Two
 * sources, each an event with its own evidence — the DDL holds the same rules by name, this is the row as the code
 * reads it:
 *
 * - `BROKER`: the order the plan holds ended without filling (CANCELED, EXPIRED, REJECTED), read from the broker's
 *   own order state — the order's ticket, its state, and the broker's stamp of its end, verbatim.
 * - `WITHDRAWN`: he said so himself ("I withdrew this plan"), on a plan that holds no order. No broker evidence.
 */
export const ClosedOrderStateSchema = z.enum(['CANCELED', 'EXPIRED', 'REJECTED'])

const OrderTicketSchema = TicketSchema.refine((ticket) => ticket.startsWith('ORDER:'), 'a closure names an ORDER: ticket')

export const PlanClosureSchema = z.discriminatedUnion('source', [
  z.strictObject({
    id: IdSchema,
    card_id: IdSchema,
    source: z.literal('BROKER'),
    order_ticket: OrderTicketSchema,
    order_state: ClosedOrderStateSchema,
    broker_time: BrokerTimeSchema,
    closed_at: IsoInstantSchema,
    created_at: IsoInstantSchema,
  }),
  z.strictObject({
    id: IdSchema,
    card_id: IdSchema,
    source: z.literal('WITHDRAWN'),
    order_ticket: z.null(),
    order_state: z.null(),
    broker_time: z.null(),
    closed_at: IsoInstantSchema,
    created_at: IsoInstantSchema,
  }),
])

export type ClosedOrderState = z.infer<typeof ClosedOrderStateSchema>
export type PlanClosure = z.infer<typeof PlanClosureSchema>
export type BrokerClosure = Extract<PlanClosure, { source: 'BROKER' }>
