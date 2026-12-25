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
 * **An order E-6 removes when the day stops** (PAUSE-1, D-1119): live in its window, its cancel not yet written — the set
 * the executor's tick hands its day gate (`pass.ts`), and the set the stop's confirmation counts (`countAwaitingDayGate`,
 * rule 6). One predicate, so the number he is told is the number removed; if they ever differ, this is fixed — never E-6.
 */
export const awaitsDayGate = (order: Pick<ExecutorOrder, 'status' | 'created_at' | 'expires_at' | 'cancel_id'>, nowMs: number): boolean =>
  order.cancel_id === null && isLiveAt(order, nowMs)

/**
 * **How long a written cancel waits for MetaTrader's answer before he may write it again** (EXEC-CANCEL-1, D-1087; his
 * ruling of 2026-11-23 14:34: "seconds, not minutes"). A healthy answer is in the ledger within ~7 s at worst — the EA's
 * 1-s timer, its three tries ~0.5 s apart, the journal's 5-s tick; his six answered cancels took 0.4–5.1 s — so 15 s is
 * about twice the worst healthy case. Shorter than the EA's 30-s STALE on purpose: a second cancel cannot act twice (it
 * names its order; one already gone is answered REMOVED on its own id), so nothing waits for the first to be dead.
 */
export const CANCEL_ANSWER_MS = 15_000

/**
 * **Where a row's cancel stands, for his press** (D-1087) — `none`: no cancel; `open`: written and unanswered inside
 * `CANCEL_ANSWER_MS` (one open cancel per order: his press is shut); `refused`: the EA refused it; `unanswered`: no answer
 * by the bound, or written before 0073 with no moment. The last two are **spent** — he may press again. Read only where he
 * presses (the face, the second press's admission, the line's words): **what the journal believes of the order never
 * reads it** — S7, E-6, the live count and the replace read the status and `cancel_id` (R8). Its SQL twin, in whole
 * milliseconds, is `executor-cancels.ts`'s `SPENT`.
 */
export type CancelState = 'none' | 'open' | 'refused' | 'unanswered'
export function cancelStateOf(order: Pick<ExecutorOrder, 'cancel_id' | 'cancel_at' | 'cancel_refusal'>, nowMs: number): CancelState {
  if (order.cancel_id === null) return 'none'
  if (order.cancel_refusal !== null) return 'refused'
  return order.cancel_at === null || nowMs >= Date.parse(order.cancel_at) + CANCEL_ANSWER_MS ? 'unanswered' : 'open'
}
export const isSpent = (state: CancelState): boolean => state === 'refused' || state === 'unanswered'

/**
 * **The journal's tries in all to remove one order** (0085, EXEC-CANCEL-2, D-1100) — the ceiling of `cancel_try`, here as
 * the table holds it: core imports no module (C13), so the rule's own `CANCEL_TRIES` (`shared/executor/cancel-retry.ts`) is
 * held equal to this and to 0085's CHECK by that module's unit guard.
 */
export const CANCEL_TRY_CEILING = 4

/**
 * **A doubt, and its settlement** (0086, EXEC-SENT-1, D-1102): the EA's unclear answer a settlement starts from — a
 * SEND_FAILED whose code cannot rule out a placed order, or a DUPLICATE_ID — who decided (`JOURNAL`, its read of
 * MetaTrader; `OWNER`, his press), and what a found row becomes: what MetaTrader shows of its order. Each decision is
 * also a row of `executor_settlements` (`executor-settlement.ts`).
 */
export const DOUBT_REFUSALS = ['SEND_FAILED', 'DUPLICATE_ID'] as const
export const SETTLERS = ['JOURNAL', 'OWNER'] as const
export const FOUND_STATUSES = ['PLACED', 'FILLED', 'EXPIRED', 'REMOVED'] as const
export type FoundStatus = (typeof FOUND_STATUSES)[number]
const isFound = (status: ExecutorStatus): status is FoundStatus => (FOUND_STATUSES as readonly ExecutorStatus[]).includes(status)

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

export const ExecIdSchema = z.string().regex(/^[0-9a-z]{8}$/, 'expected eight base-36 characters')
export const BrokerWallTimeSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/, 'expected the broker wall clock, YYYY-MM-DDTHH:MM:SS')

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
    /**
     * MetaTrader's retcode with a SEND_FAILED refusal of the row's cancel (0083, EXEC-CANCEL-1, D-1088) — so the card says
     * why («متاتریدر به سرور بروکر وصل نبود (کد 10031)»), never «بروکر نپذیرفت» for the terminal's own. Defaults to null:
     * a backup from before 0083 restores as it was, and a refusal read before it keeps no code.
     */
    cancel_retcode: z.int().min(1).max(2_147_483_647).nullable().default(null),
    /**
     * Which of the journal's own tries the row's cancel is, from the second on (0085, EXEC-CANCEL-2, D-1100): 2 to
     * `CANCEL_TRY_CEILING`. Null for a first cancel — his, or the journal's — and for every cancel written before 0085;
     * defaults to null, so a backup from before 0085 restores as it was.
     */
    cancel_try: z.int().min(2).max(CANCEL_TRY_CEILING).nullable().default(null),
    /**
     * The settlement of a doubt (0086, EXEC-SENT-1, D-1102): the EA's unclear answer it started from (set once, never
     * changed — a trigger), who made the latest decision, and when (UTC) — what S7's "a read after the decision"
     * compares. All three default to null: no row is settled before 0086, and a backup from before it restores as it was.
     */
    doubt: z.enum(DOUBT_REFUSALS).nullable().default(null),
    settled_by: z.enum(SETTLERS).nullable().default(null),
    settled_at: UtcInstantSchema.nullable().default(null),
    /**
     * Which half of a two-target plan this order places, and — on half 2 — the half 1 it goes with (0096, PLAN-PARTS-2,
     * D-1235). Both null on an order of a one-target plan; both default to null: a backup from before 0096 restores as it was.
     */
    part: z.union([z.literal(1), z.literal(2)]).nullable().default(null),
    part_of: ExecIdSchema.nullable().default(null),
    last_ack_n: z.int().nonnegative(),
    created_at: UtcInstantSchema,
    updated_at: UtcInstantSchema,
  })
  .refine((row) => (row.refusal !== null) === (row.status === 'REFUSED'), { message: 'a refusal goes with REFUSED, and only with it', path: ['refusal'] })
  .refine((row) => (row.cancel_id === null) === (row.cancel_reason === null), { message: 'a cancel has both its id and its reason', path: ['cancel_reason'] })
  .refine((row) => row.cancel_refusal === null || row.cancel_id !== null, { message: 'a cancel refusal needs a cancel', path: ['cancel_refusal'] })
  .refine((row) => row.cancel_at === null || row.cancel_id !== null, { message: 'a cancel’s moment needs a cancel', path: ['cancel_at'] })
  // `executor_cancel_retcode_explains_a_send_failure` (0083).
  .refine((row) => row.cancel_retcode === null || row.cancel_refusal === 'SEND_FAILED', { message: 'a cancel’s code goes with its SEND_FAILED', path: ['cancel_retcode'] })
  // `executor_cancel_try_is_the_journals_retry` (0085) — every clause: a cancel, its moment, its reason, never his own.
  .refine((row) => row.cancel_try === null || (row.cancel_id !== null && row.cancel_at !== null && row.cancel_reason !== null && row.cancel_reason !== 'OWNER'), {
    message: 'a cancel’s try is the journal’s own, with its cancel and its moment', path: ['cancel_try'],
  })
  // `executor_doubt_is_an_unclear_answer` (0086): settled not placed keeps its refusal; found is what MetaTrader showed, with its order.
  .refine((row) => row.doubt === null || (row.status === 'REFUSED' ? row.refusal === row.doubt : isFound(row.status) && row.refusal === null && row.order_ticket !== null), {
    message: 'a doubt is the row’s own unclear refusal, or a found order with its ticket', path: ['doubt'],
  })
  // `executor_settled_by_goes_with_a_doubt`, `executor_settled_at_is_utc_with_its_decision` (0086).
  .refine((row) => (row.settled_by === null) === (row.doubt === null), { message: 'a doubt is settled by someone, and only a doubt', path: ['settled_by'] })
  .refine((row) => (row.settled_at === null) === (row.settled_by === null) && (row.settled_at === null || Date.parse(row.settled_at) >= Date.parse(row.created_at)), {
    message: 'a decision has its moment, never before the order was written', path: ['settled_at'],
  })
  .refine((row) => (row.cancel_price === null) === (row.cancel_when === null), { message: 'a price cancel has both its level and its side', path: ['cancel_when'] })
  .refine((row) => row.ended_broker === null || !isLive(row.status), { message: 'an end’s moment is never on a live order', path: ['ended_broker'] })
  .refine((row) => row.ended_cause === null || (row.status === 'REMOVED' && row.cancel_price !== null && row.ended_broker !== null), {
    message: 'a price removal is a REMOVED order with a level and its moment', path: ['ended_cause'],
  })
  .refine((row) => row.replaces !== row.id, { message: 'an order never replaces itself', path: ['replaces'] })
  // `executor_part_of_goes_with_the_second_half`, `executor_part_of_another` (0096).
  .refine((row) => (row.part === 2) === (row.part_of !== null), { message: 'a second half names its first half, and only a second half does', path: ['part_of'] })
  .refine((row) => row.part_of !== row.id, { message: 'an order is never its own first half', path: ['part_of'] })
  // `executor_expires_at_within_a_day`, `executor_expires_at_is_its_broker_time` (0078, data-integrity-reviewer's m1).
  .refine((row) => row.expires_at === null || expiresAtFits(row.expires_at, row.created_at, row.expires_broker), {
    message: 'an order’s end is after its writing, within a day, and its broker time less a whole-minute offset', path: ['expires_at'],
  })
export type ExecutorOrder = z.infer<typeof ExecutorOrderSchema>
