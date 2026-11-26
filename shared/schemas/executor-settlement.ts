import { z } from 'zod'

import { BrokerWallTimeSchema, DOUBT_REFUSALS, ExecIdSchema, SETTLERS } from './executor-order.ts'
import { UtcInstantSchema } from './primitives.ts'

/**
 * **One decision about a doubt, kept as it was made** (`executor_settlements`, migration 0086; EXEC-SENT-1, D-1102) —
 * every settlement of an order MetaTrader answered unclearly: who decided, what, on which read, and what the row held
 * just before. Never rewritten (a trigger refuses an UPDATE); deleted only with its order, by cascade (a trigger refuses
 * a lone delete). Each rule below is one the table holds too, under the name given (D-087).
 */
export const SETTLE_VERDICTS = ['PLACED', 'FILLED', 'EXPIRED', 'REMOVED', 'NOT_PLACED'] as const
export type SettleVerdictWord = (typeof SETTLE_VERDICTS)[number]

const ENDS: readonly SettleVerdictWord[] = ['FILLED', 'EXPIRED', 'REMOVED']

export const ExecutorSettlementSchema = z
  .strictObject({
    order_id: ExecIdSchema,
    /** `executor_settlement_seq_counts`: its number among the order's decisions, from 1. */
    seq: z.int().min(1),
    decided_by: z.enum(SETTLERS),
    verdict: z.enum(SETTLE_VERDICTS),
    /** `executor_settlement_ticket_is_an_order`. */
    order_ticket: z.string().regex(/^ORDER:[1-9]\d*$/).nullable(),
    /** `executor_settlement_position_is_a_position`. */
    position_ticket: z.string().regex(/^POSITION:[1-9]\d*$/).nullable(),
    /** The order's end on the broker's wall clock, as MetaTrader said it (`executor_settlement_end_is_broker_wall_time`). */
    ended_broker: BrokerWallTimeSchema.nullable(),
    decided_at: UtcInstantSchema,
    /** When the read the journal judged was asked (`executor_settlement_read_is_utc`): never after the decision. */
    read_at: UtcInstantSchema.nullable(),
    prior_status: z.enum(['REFUSED', 'PLACED']),
    prior_refusal: z.enum(DOUBT_REFUSALS).nullable(),
    prior_retcode: z.int().nullable(),
    prior_ended_broker: BrokerWallTimeSchema.nullable(),
  })
  .refine((row) => row.read_at === null || Date.parse(row.read_at) <= Date.parse(row.decided_at), { message: 'a decision comes after the read it judged', path: ['read_at'] })
  // `executor_settlement_shape`, clause by clause.
  .refine((row) => (row.verdict === 'NOT_PLACED') === (row.order_ticket === null), { message: 'found names its order; not placed names none', path: ['order_ticket'] })
  .refine((row) => (row.verdict === 'FILLED') === (row.position_ticket !== null), { message: 'a fill names its position, nothing else does', path: ['position_ticket'] })
  .refine((row) => ENDS.includes(row.verdict) === (row.ended_broker !== null), { message: 'an end names its moment, and only an end', path: ['ended_broker'] })
  .refine((row) => row.decided_by === 'OWNER' || row.read_at !== null, { message: 'the journal names the read it judged', path: ['read_at'] })
  .refine((row) => (row.prior_status === 'REFUSED') === (row.prior_refusal !== null), { message: 'a doubt’s refusal is kept with it', path: ['prior_refusal'] })
  .refine((row) => row.prior_status === 'REFUSED' || ENDS.includes(row.verdict), { message: 'an adopted order only ends', path: ['verdict'] })
  .refine((row) => row.prior_status === 'REFUSED' || row.decided_by === 'JOURNAL', { message: 'his word is given on a doubt only', path: ['decided_by'] })
export type ExecutorSettlement = z.infer<typeof ExecutorSettlementSchema>
