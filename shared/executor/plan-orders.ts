import type { ExecutorOrder, ExecutorStatus } from '../schemas/executor-order.ts'

/**
 * **May this plan be sent again? — judged over every order it ever had** (UX-9 item 1; the owner's ruling narrowing
 * D-388 and D-713's M1, D-1013). Pure, and with no clock on purpose.
 *
 * - **At most one live order per plan, and none after a fill.** A plan is freed for another send only by **an end
 *   answer that rules out a live order**: REMOVED (cancelled, or the broker's own rejection after placing), EXPIRED, a
 *   REFUSED its check gave before any `OrderSend` or the server refused for a definite reason, WOULD_PLACE (DRY_RUN:
 *   nothing was placed), UNSENT (no file was written).
 * - **Age frees nothing** (data-integrity-reviewer, S2): the EA falls back to GTC on a symbol with no specified expiry,
 *   so a PLACED order whose end never came can outlive `LIVE_FOR_MS` and still fill; a SENT one may have been placed by
 *   an EA that stopped before answering (D-716). Both keep the plan refused until their answer is read.
 * - **A refusal that cannot rule out a placed order is not an end** (M1): DUPLICATE_ID is the EA's recovery answer
 *   when its claimed order is not found — it may have filled meanwhile. SEND_FAILED frees the plan only on a DEFINITE
 *   refusal of the server's or the terminal's (`DEFINITE_REFUSALS`, an allow-list — reviewer M-A): the EA reports only
 *   its last attempt's code, and a code that passes (a retry followed) or one that says the server took it
 *   (PLACED/DONE with no ticket) may hide an order. Such a plan is never sent again; he looks in MetaTrader.
 * - **An order the day's deals name is filled, whatever its row says** (reviewer M-B): the EA answers REMOVED or
 *   EXPIRED from the order's state without looking at a part fill made while it was off (D-718). `dealtOrders` is the
 *   `ORDER:<n>` of every deal the guard's last read holds.
 * - **Known limit (D-1013):** a TIMEOUT on one attempt followed by a definite refusal on the next is reported as the
 *   refusal — only an EA change (report the worst code) closes that.
 * - **A settled doubt is not unknown** (EXEC-SENT-1, D-1102): found, it is what MetaTrader showed — its status, read as
 *   any row's; settled not placed, it is an end of its own (`resend`, `NOT_PLACED`) — which `ownOrdersOfJudged` frees
 *   only on a read after the decision without its mark (`settle-read` until then).
 * - **The words' own facts** (EXEC-SENT-1, D-1106): a wait says since when, a doubt which order, MetaTrader's answer and — gathered
 *   at the send, never judged on — what the journal's look for it has found so far (`DoubtLook`).
 */
export interface DoubtLook {
  /** When the latest read of MetaTrader's deals since the doubt was asked for (UTC); null with none. */
  readonly read_at: string | null
  /** The order with its mark is another live card's own ticket (V7): that card is settled first. */
  readonly held: { readonly order: string; readonly card: string } | null
}

export type OwnOrdersReason =
  | { readonly key: 'no-live' }
  | { readonly key: 'resend'; readonly last: ResendLast }
  | { readonly key: 'plan-waiting'; readonly since: string }
  | { readonly key: 'plan-live'; readonly expires_broker: string }
  | { readonly key: 'plan-cancelling' }
  | { readonly key: 'plan-unknown'; readonly order: string; readonly refusal: NonNullable<ExecutorOrder['doubt']>; readonly retcode: number | null; readonly look: DoubtLook | null }
  | { readonly key: 'plan-filled' }
  /** Ended in MetaTrader, and no deals read made after that end yet — said at the send, never here (DEALS-1, D-1048). */
  | { readonly key: 'no-facts' }
  /** Settled not placed, and no read since that may free it (EXEC-SENT-1) — said at the send by `ownOrdersOfJudged`. */
  | { readonly key: 'settle-read' }

export type EndedStatus = Extract<ExecutorStatus, 'REMOVED' | 'EXPIRED' | 'REFUSED' | 'WOULD_PLACE' | 'UNSENT'>
/** How the newest order ended, as the resend says it — a REFUSED settled not placed is said as such (EXEC-SENT-1). */
export type ResendLast = EndedStatus | 'NOT_PLACED'

export interface OwnOrders {
  readonly pass: boolean
  readonly reason: OwnOrdersReason
}

/** A plan that never had an order — and the plan form's moment, which does not judge S7 at all (`plan-gates.ts`). */
export const NO_ORDERS: OwnOrders = { pass: true, reason: { key: 'no-live' } }

/**
 * **The retcodes that refuse an order for certain** — the request was refused and no order exists: REJECT, CANCEL,
 * INVALID (request, volume, price, stops, expiration, fill, order), TRADE_DISABLED, MARKET_CLOSED, NO_MONEY, NO_CHANGES,
 * the server's and the terminal's «Algo Trading» (10026, 10027 — the first live send, D-761), LOCKED, FROZEN, ONLY_REAL,
 * LIMIT_ORDERS, LIMIT_VOLUME. Every other code is not known to have left nothing behind.
 */
export const DEFINITE_REFUSALS: readonly number[] = [
  10_006, 10_007, 10_013, 10_014, 10_015, 10_016, 10_017, 10_018, 10_019, 10_022, 10_025, 10_026, 10_027, 10_028, 10_029,
  10_030, 10_032, 10_033, 10_034, 10_035,
]

type Judged = Pick<ExecutorOrder, 'id' | 'status' | 'refusal' | 'retcode' | 'cancel_id' | 'expires_broker' | 'created_at' | 'order_ticket' | 'doubt' | 'settled_by'>

/**
 * A REFUSED that cannot rule out a placed order, and that nobody has settled (EXEC-SENT-1) — the same rule the owner's
 * count reads (`unlinked-fills.ts`, its SQL twin: the two are held equal by `unlinked-fills.integration.test.ts`).
 */
export const outcomeUnknown = (order: Pick<ExecutorOrder, 'status' | 'refusal' | 'retcode' | 'settled_by'>): boolean =>
  order.status === 'REFUSED' && order.settled_by === null &&
  (order.refusal === 'DUPLICATE_ID' || (order.refusal === 'SEND_FAILED' && (order.retcode === null || !DEFINITE_REFUSALS.includes(order.retcode))))

/** Settled not placed (EXEC-SENT-1): still REFUSED, with the doubt it came from. Found rows carry their found status. */
export const isNotPlaced = (order: Pick<ExecutorOrder, 'status' | 'doubt'>): boolean => order.status === 'REFUSED' && order.doubt !== null

export function ownOrdersOf(orders: readonly Judged[], dealtOrders: ReadonlySet<string> = new Set()): OwnOrders {
  const dealt = (order: Judged): boolean => order.order_ticket !== null && dealtOrders.has(order.order_ticket)
  if (orders.some((order) => order.status === 'FILLED' || dealt(order))) return { pass: false, reason: { key: 'plan-filled' } }
  const placed = orders.find((order) => order.status === 'PLACED')
  if (placed !== undefined) {
    return { pass: false, reason: placed.cancel_id === null ? { key: 'plan-live', expires_broker: placed.expires_broker } : { key: 'plan-cancelling' } }
  }
  const waiting = orders.find((order) => order.status === 'SENT')
  if (waiting !== undefined) return { pass: false, reason: { key: 'plan-waiting', since: waiting.created_at } }
  const doubt = orders.find(outcomeUnknown)
  if (doubt !== undefined) {
    return { pass: false, reason: { key: 'plan-unknown', order: doubt.id, refusal: doubt.refusal === 'DUPLICATE_ID' ? 'DUPLICATE_ID' : 'SEND_FAILED', retcode: doubt.retcode, look: null } }
  }
  const newest = [...orders].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
  if (newest === undefined) return NO_ORDERS
  // Every row is an end by now: FILLED, PLACED and SENT are taken above.
  if (!isEnded(newest.status)) throw new Error(`an order still ${newest.status} reached the resend`)
  return { pass: true, reason: { key: 'resend', last: isNotPlaced(newest) ? 'NOT_PLACED' : newest.status } }
}

const ENDED: readonly ExecutorStatus[] = ['REMOVED', 'EXPIRED', 'REFUSED', 'WOULD_PLACE', 'UNSENT']
const isEnded = (status: ExecutorStatus): status is EndedStatus => ENDED.includes(status)
