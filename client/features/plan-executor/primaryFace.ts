import { awaitsTrigger } from '../../../shared/plan-trigger.ts'
import { cancelStateOf, isSpent, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'

/**
 * **What an open plan's one primary button shows** (UX-11 item 7, his ruling of 2026-11-19 13:01; UX-11A2, D-1035) —
 * pure. ONE button with two faces, never both: «متاتریدر» while the plan has no live order, «لغو سفارش» while its order
 * is live; after the order ends (cancelled, expired, removed by its price, refused) «متاتریدر» again. Around the two:
 *
 * - **the switch off** (his plan-mode answer): the journal can send nothing, so «ثبت معامله» stays the primary, as before;
 * - **a prep-born plan waiting for «تریگر زد»**: the press takes the send's slot, as D-978 put it — «متاتریدر» is never
 *   drawn before the stamp; the stamp's line goes to the body;
 * - **an order written and not yet answered** (SENT): «لغو سفارش», shut — a cancel could overtake its PLACE (M2);
 * - **a cancel written and not yet answered**: «در حال لغو», shut — one open cancel per order, for `CANCEL_ANSWER_MS`;
 * - **a cancel refused, or unanswered past that bound** (EXEC-CANCEL-1, D-1087; his note #N-86QQX item 1): «لغو سفارش»
 *   open again at once — `retry`, the same words and look as `ready`; his press writes a new cancel. What the journal
 *   believes of the order is not this: S7 still reads it as being cancelled (`plan-cancelling`);
 * - **a filled order**: neither face (his ruling) — between the EA's FILLED and the trade's recording the plan is still in
 *   the open list, and a send would be refused (S7); a recorded or closed plan has no primary at all (`recordable`).
 *
 * The newest send decides (`ordersOf`, newest first): only it may be live (S7) — one order, or two halves (`speakingOf`).
 */
export type PrimaryFace =
  | { readonly face: 'record' }
  | { readonly face: 'trigger' }
  | { readonly face: 'send' }
  | { readonly face: 'none' }
  | { readonly face: 'cancel'; readonly order: string; readonly state: 'ready' | 'waiting' | 'cancelling' | 'retry' }

interface PrimaryFacts {
  /** The account's «اجرای پلن از ژورنال». */
  readonly enabled: boolean
  readonly plan: { readonly trigger_required: 1 | null; readonly triggered_at: string | null }
  readonly newest: Pick<ExecutorOrder, 'id' | 'status' | 'cancel_id' | 'cancel_at' | 'cancel_refusal'> | null
  /** The moment the cancel's wait is judged at — handed in, so the face stays pure. */
  readonly nowMs: number
}

function cancelFaceOf(order: Pick<ExecutorOrder, 'cancel_id' | 'cancel_at' | 'cancel_refusal'>, nowMs: number): 'ready' | 'cancelling' | 'retry' {
  const state = cancelStateOf(order, nowMs)
  return state === 'none' ? 'ready' : isSpent(state) ? 'retry' : 'cancelling'
}

type FaceOrder = NonNullable<PrimaryFacts['newest']>

/**
 * **The order of the newest send the button speaks of** (PLAN-PARTS-2, D-1239) — a one-order send's own; of two halves, the one
 * a press can still cancel (the server cancels every live half with it), then one being cancelled, then one waiting for its
 * answer, then a filled one. So «متاتریدر» comes back only once both have ended unfilled, as S7 has it.
 */
export function speakingOf<T extends FaceOrder>(send: readonly T[], nowMs: number): T | null {
  const rank = (order: T): number => {
    if (order.status === 'PLACED') return { ready: 0, retry: 1, cancelling: 2 }[cancelFaceOf(order, nowMs)]
    return order.status === 'SENT' ? 3 : order.status === 'FILLED' ? 4 : 5
  }
  return [...send].sort((a, b) => rank(a) - rank(b))[0] ?? null
}

export function primaryFaceOf({ enabled, plan, newest, nowMs }: PrimaryFacts): PrimaryFace {
  if (!enabled) return { face: 'record' }
  if (newest?.status === 'FILLED') return { face: 'none' }
  if (newest?.status === 'SENT') return { face: 'cancel', order: newest.id, state: 'waiting' }
  if (newest?.status === 'PLACED') return { face: 'cancel', order: newest.id, state: cancelFaceOf(newest, nowMs) }
  if (awaitsTrigger(plan)) return { face: 'trigger' }
  return { face: 'send' }
}
