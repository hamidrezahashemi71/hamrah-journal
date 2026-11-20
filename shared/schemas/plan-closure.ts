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
 * - `EXPIRED` «منقضی شد» (0077, UX-11 items 1 and 14(a)): the plan's time ran out — his press, or the journal's when its
 *   order ended by its time and was not sent again. No broker evidence.
 * - `LAPSED` «بسته شد» (0077, UX-11 item 14): the plan closed by itself — never sent and past its moment, or its order
 *   cancelled or removed by its price and not sent again. No broker evidence.
 * - `STRUCTURAL` «لغو ساختاری» (0079, PLAN-CANCEL-1A): a plan never placed closed by itself on its structural cancel's
 *   touch (the lapse rule, D-1045). No broker evidence.
 *
 * The four without evidence are his to undo («باز کردن دوباره», `reopenRefusal`); the broker's is not.
 */
export const ClosedOrderStateSchema = z.enum(['CANCELED', 'EXPIRED', 'REJECTED'])

const OrderTicketSchema = TicketSchema.refine((ticket) => ticket.startsWith('ORDER:'), 'a closure names an ORDER: ticket')

/** The closures that carry no broker evidence — the ones he may undo. */
export const OWN_CLOSURE_SOURCES = ['WITHDRAWN', 'EXPIRED', 'LAPSED', 'STRUCTURAL'] as const
export type OwnClosureSource = (typeof OWN_CLOSURE_SOURCES)[number]

const ownClosure = <S extends OwnClosureSource>(source: S) => z.strictObject({
  id: IdSchema,
  card_id: IdSchema,
  source: z.literal(source),
  order_ticket: z.null(),
  order_state: z.null(),
  broker_time: z.null(),
  closed_at: IsoInstantSchema,
  created_at: IsoInstantSchema,
})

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
  ownClosure('WITHDRAWN'),
  ownClosure('EXPIRED'),
  ownClosure('LAPSED'),
  ownClosure('STRUCTURAL'),
])

export type ClosedOrderState = z.infer<typeof ClosedOrderStateSchema>
export type PlanClosure = z.infer<typeof PlanClosureSchema>
export type BrokerClosure = Extract<PlanClosure, { source: 'BROKER' }>
export type ClosureSource = PlanClosure['source']
