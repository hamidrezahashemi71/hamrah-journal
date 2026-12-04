import { brokerUnixOfStamp } from '../broker-clock.ts'
import type { ExecutorOrder } from '../schemas/executor-order.ts'

/**
 * **An order of his plans that ended WITHOUT a fill — whether he is told, and why** (ORDER-END-1 part 2, D-1138; his ruling of
 * 2026-11-26 14:49) — pure; ONE rule for the desktop window (`server/live/order-end-voice.ts`) and the day page's toast
 * (`plan-executor`'s scope), so the two can never disagree. In this order:
 *
 * - **A row with a doubt** (EXEC-SENT-1) → never: its settlement has its own line, and the turn-up its own window — one event,
 *   one window. A send settled «گذاشته نشد» is REFUSED, not an order that ended.
 * - **EXPIRED** → «منقضی شد», whoever's cancel was pending (the time ended it, not the cancel).
 * - **REMOVED by its price condition** (`ended_cause` PRICE, the EA's own) → «برداشته شد: Bid به {level} رسید» — the EA's cause
 *   wins over any cancel on the row: his cancel refused or not yet carried out did not end it (data-integrity-reviewer's M2).
 * - **REMOVED by the journal's cancel** — its reason (PLAN_CLOSED, a day gate, «پایان روز») while that cancel was not refused
 *   (`cancel_refusal` null; a retry writes a new cancel with the refusal cleared) → «لغو شد: {reason}».
 * - **REMOVED by HIS cancel** (OWNER, not refused) → never: his own act (his ruling: his own cancel raises none).
 * - **REMOVED with no cause and no cancel in force** — by hand in MetaTrader or by the broker; the EA cannot say who → never
 *   (most likely his own act; said in the D-row, his to rule).
 *
 * **The end's own moment** is `ended_broker` (the EA's stamp of the order's done time) less the row's own broker offset —
 * `expires_broker` less `expires_at`, whole minutes by 0078's CHECK. That offset is the SEND's: an order alive across a broker
 * clock change (a weekend) reads an hour off and is not told — it fails closed (data-integrity-reviewer's m2). A row with no
 * `ended_broker` or no `expires_at` (before 0078) has no moment and is not told. **Fresh**: at most `ORDER_END_FRESH_MS` before
 * now — a catch-up (the journal off, the EA's answer read at the start) is never news; its card says it.
 */
export const ORDER_END_FRESH_MS = 120_000

type Reason = NonNullable<ExecutorOrder['cancel_reason']>
/** The journal's own reasons — every cancel reason but his. */
export type JournalReason = Exclude<Reason, 'OWNER'>

export type OrderEndWhy =
  | { readonly cause: 'EXPIRED' }
  | { readonly cause: 'PRICE'; readonly level: string | null }
  | { readonly cause: 'JOURNAL'; readonly reason: JournalReason }

/** What the rule reads of an order — `executor_orders`'s own columns. */
export type OrderEndRow = Pick<ExecutorOrder,
  'id' | 'account_id' | 'status' | 'doubt' | 'cancel_reason' | 'cancel_refusal' | 'ended_cause' | 'cancel_price' | 'ended_broker' | 'expires_broker' | 'expires_at'>

/** An ended order as the server's listener reads it (`listFreshOrderEnds`), with the plan it was sent from. */
export interface FreshOrderEnd extends OrderEndRow {
  /** When the row was last written — the run's start bound, never the end's own moment (that is `ended_broker`'s). */
  readonly updated_at: string
  readonly plan_ref: string | null
  readonly symbol: string | null
  readonly direction: 'LONG' | 'SHORT' | null
}

const isJournalReason = (reason: Reason): reason is JournalReason => reason !== 'OWNER'

/** Why the order ended unfilled, as he is told it — null: not an end he is told of. */
export function orderEndWhy(row: OrderEndRow): OrderEndWhy | null {
  if (row.doubt !== null) return null
  if (row.status === 'EXPIRED') return { cause: 'EXPIRED' }
  if (row.status !== 'REMOVED') return null
  if (row.ended_cause === 'PRICE') return { cause: 'PRICE', level: row.cancel_price }
  if (row.cancel_reason === null || row.cancel_refusal !== null || !isJournalReason(row.cancel_reason)) return null
  return { cause: 'JOURNAL', reason: row.cancel_reason }
}

/** The end's instant (ms), from the EA's stamp and the row's own offset — null when the row cannot say it. */
export function orderEndMs(row: Pick<OrderEndRow, 'ended_broker' | 'expires_broker' | 'expires_at'>): number | null {
  if (row.ended_broker === null || row.expires_at === null) return null
  const offsetSeconds = brokerUnixOfStamp(row.expires_broker) - Math.floor(Date.parse(row.expires_at) / 1000)
  return (brokerUnixOfStamp(row.ended_broker) - offsetSeconds) * 1000
}

/** An end he is told of now: one the rule names, whose moment is known and at most `ORDER_END_FRESH_MS` old (and not ahead). */
export function orderEndToTell(row: OrderEndRow, nowMs: number): { readonly why: OrderEndWhy; readonly endedMs: number } | null {
  const why = orderEndWhy(row)
  const endedMs = orderEndMs(row)
  if (why === null || endedMs === null) return null
  const age = nowMs - endedMs
  return age >= -ORDER_END_FRESH_MS && age <= ORDER_END_FRESH_MS ? { why, endedMs } : null
}
