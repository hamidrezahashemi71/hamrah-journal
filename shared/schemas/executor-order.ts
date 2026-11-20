import { z } from 'zod'

import { brokerUnixOfStamp } from '../broker-clock.ts'
import { EXPIRY_KINDS } from '../executor/expiry-report.ts'
import { CANCEL_REASONS, CANCEL_REFUSAL_CODES, CANCEL_WHENS, DECIMAL, END_CAUSES, REFUSAL_CODES } from '../executor/protocol.ts'
import { IdSchema, UtcInstantSchema } from './primitives.ts'

/**
 * **One row of the executor ledger** (`executor_orders`, migration 0044; EXEC-1 item 6, spec §3). Each rule below is
 * one the table holds too, under the name given (D-087).
 */

/**
 * `executor_status_is_known`: the journal's SENT, then the EA's answers. UNSENT is the journal's own end: the row was
 * written first and its request file then could not be — no order can exist (data-integrity-reviewer, M3).
 */
export const EXECUTOR_STATUSES = ['SENT', 'UNSENT', 'WOULD_PLACE', 'PLACED', 'REFUSED', 'REMOVED', 'EXPIRED', 'FILLED'] as const
export const ExecutorStatusSchema = z.enum(EXECUTOR_STATUSES)
export type ExecutorStatus = z.infer<typeof ExecutorStatusSchema>

/**
 * **Live** — an order that is, or may be, waiting in MetaTrader: written and unanswered, or placed. What S7 refuses a
 * second of, what E-6 removes, and what an account's delete names. WOULD_PLACE is DRY_RUN's answer: nothing is there.
 */
export const LIVE_STATUSES: readonly ExecutorStatus[] = ['SENT', 'PLACED']
export const isLive = (status: ExecutorStatus): boolean => LIVE_STATUSES.includes(status)

/**
 * **How long an order can be live at all — its own end** (UX-11A2 item 6, D-1034): the time he gave it at the send, up to
 * the broker day's end (`expires_at`, 0078), when the broker or the EA removes it (ORDER_TIME_SPECIFIED, or the EA's own
 * removal). Five minutes' grace past that, for its answer. An order written before 0078 has no `expires_at`: its end was
 * at most 60 minutes after the send (`expiryOf`, then a cap), so it keeps the window it always had, 65 minutes from
 * `created_at`. An order still SENT or PLACED past its window is one whose end the EA never reported (the EA off): it no
 * longer adds to E-6's R9 sum, is no longer removed by E-6, and no longer holds an account's delete or a restore
 * (data-integrity-reviewer's minor note) — but it still keeps its plan, and an either/or sibling, from being sent again:
 * age is not an end (UX-9, D-1013; `ownOrdersOf`). The SQL twin is `LIVE_NOW` (`executor-orders.ts`).
 */
export const END_GRACE_MS = 5 * 60_000
export const LIVE_FOR_MS = 65 * 60_000
export const liveUntilMs = (order: Pick<ExecutorOrder, 'created_at' | 'expires_at'>): number =>
  order.expires_at === null ? Date.parse(order.created_at) + LIVE_FOR_MS : Date.parse(order.expires_at) + END_GRACE_MS
export const isLiveAt = (order: Pick<ExecutorOrder, 'status' | 'created_at' | 'expires_at'>, nowMs: number): boolean =>
  isLive(order.status) && liveUntilMs(order) > nowMs

/**
 * `executor_expires_at_within_a_day` and `executor_expires_at_is_its_broker_time` (0078): an order's end is after its
 * writing and within a day of it, and is its `expires_broker` less a whole-minute offset within ±14 hours — whole
 * seconds, as the table's `unixepoch` reads them.
 */
function expiresAtFits(expiresAt: string, createdAt: string, expiresBroker: string): boolean {
  const end = Date.parse(expiresAt)
  const written = Date.parse(createdAt)
  const offset = brokerUnixOfStamp(expiresBroker) - Math.floor(end / 1000)
  return end > written && end <= written + 86_400_000 && Math.abs(offset) <= 14 * 3600 && offset % 60 === 0
}

const ExecIdSchema = z.string().regex(/^[0-9a-z]{8}$/, 'expected eight base-36 characters')
const BrokerWallTimeSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/, 'expected the broker wall clock, YYYY-MM-DDTHH:MM:SS')

export const ExecutorOrderSchema = z
  .strictObject({
    id: ExecIdSchema,
    account_id: IdSchema,
    /** Null once he destroyed the plan for good — the row stays (SET NULL, M6). */
    plan_card_id: IdSchema.nullable(),
    login: z.int().positive(),
    status: ExecutorStatusSchema,
    refusal: z.enum(REFUSAL_CODES).nullable(),
    retcode: z.int().nullable(),
    risk_minor: z.int().nonnegative(),
    expires_broker: BrokerWallTimeSchema,
    order_ticket: z.string().regex(/^ORDER:[1-9]\d*$/).nullable(),
    position_ticket: z.string().regex(/^POSITION:[1-9]\d*$/).nullable(),
    cancel_id: ExecIdSchema.nullable(),
    cancel_reason: z.enum(CANCEL_REASONS).nullable(),
    cancel_refusal: z.enum(CANCEL_REFUSAL_CODES).nullable(),
    /**
     * When the cancel was written (0073, UX-9) — null for one written before it, whose moment was never kept. Defaults to
     * null so a backup from before 0073, which has no such key, restores as it was.
     */
    cancel_at: UtcInstantSchema.nullable().default(null),
    /**
     * His conditions and each end's cause and moment (0074, UX-10C) — every one defaulting to null, so a backup from
     * before 0074 restores as it was. The level is text at the symbol's digits, as the request carried it.
     */
    cancel_price: z.string().regex(DECIMAL).regex(/[1-9]/, 'a level above zero').nullable().default(null),
    cancel_when: z.enum(CANCEL_WHENS).nullable().default(null),
    expiry_kind: z.enum(EXPIRY_KINDS).nullable().default(null),
    ended_broker: BrokerWallTimeSchema.nullable().default(null),
    ended_cause: z.enum(END_CAUSES).nullable().default(null),
    /**
     * The order's own end in UTC (0078, UX-11A2 item 6) — `expires_broker` less the offset its send was judged with,
     * written with the row. Null on an order written before 0078, whose end was at most 60 minutes after its send;
     * defaults to null so a backup from before 0078 restores as it was.
     */
    expires_at: UtcInstantSchema.nullable().default(null),
    /** The order this one put a change of his conditions in place of (0078, item 11) — another of the same plan. */
    replaces: ExecIdSchema.nullable().default(null),
    last_ack_n: z.int().nonnegative(),
    created_at: UtcInstantSchema,
    updated_at: UtcInstantSchema,
  })
  .refine((row) => (row.refusal !== null) === (row.status === 'REFUSED'), { message: 'a refusal goes with REFUSED, and only with it', path: ['refusal'] })
  .refine((row) => (row.cancel_id === null) === (row.cancel_reason === null), { message: 'a cancel has both its id and its reason', path: ['cancel_reason'] })
  .refine((row) => row.cancel_refusal === null || row.cancel_id !== null, { message: 'a cancel refusal needs a cancel', path: ['cancel_refusal'] })
  .refine((row) => row.cancel_at === null || row.cancel_id !== null, { message: 'a cancel’s moment needs a cancel', path: ['cancel_at'] })
  .refine((row) => (row.cancel_price === null) === (row.cancel_when === null), { message: 'a price cancel has both its level and its side', path: ['cancel_when'] })
  .refine((row) => row.ended_broker === null || !isLive(row.status), { message: 'an end’s moment is never on a live order', path: ['ended_broker'] })
  .refine((row) => row.ended_cause === null || (row.status === 'REMOVED' && row.cancel_price !== null && row.ended_broker !== null), {
    message: 'a price removal is a REMOVED order with a level and its moment', path: ['ended_cause'],
  })
  .refine((row) => row.replaces !== row.id, { message: 'an order never replaces itself', path: ['replaces'] })
  // `executor_expires_at_within_a_day`, `executor_expires_at_is_its_broker_time` (0078, data-integrity-reviewer's m1).
  .refine((row) => row.expires_at === null || expiresAtFits(row.expires_at, row.created_at, row.expires_broker), {
    message: 'an order’s end is after its writing, within a day, and its broker time less a whole-minute offset', path: ['expires_at'],
  })
export type ExecutorOrder = z.infer<typeof ExecutorOrderSchema>
