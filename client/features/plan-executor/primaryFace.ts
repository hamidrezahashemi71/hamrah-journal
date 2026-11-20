import { awaitsTrigger } from '../../../shared/plan-trigger.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'

/**
 * **What an open plan's one primary button shows** (UX-11 item 7, his ruling of 2026-11-19 13:01; UX-11A2, D-1035) —
 * pure. ONE button with two faces, never both: «متاتریدر» while the plan has no live order, «لغو سفارش» while its order
 * is live; after the order ends (cancelled, expired, removed by its price, refused) «متاتریدر» again. Around the two:
 *
 * - **the switch off** (his plan-mode answer): the journal can send nothing, so «ثبت معامله» stays the primary, as before;
 * - **a prep-born plan waiting for «تریگر زد»**: the press takes the send's slot, as D-978 put it — «متاتریدر» is never
 *   drawn before the stamp; the stamp's line goes to the body;
 * - **an order written and not yet answered** (SENT): «لغو سفارش», shut — a cancel could overtake its PLACE (M2);
 * - **a cancel written and not yet answered**: «در حال لغو», shut — one cancel per order;
 * - **a filled order**: neither face (his ruling) — between the EA's FILLED and the trade's recording the plan is still in
 *   the open list, and a send would be refused (S7); a recorded or closed plan has no primary at all (`recordable`).
 *
 * The newest order decides (`ordersOf`, newest first): only it may be live (S7, one live order per plan).
 */
export type PrimaryFace =
  | { readonly face: 'record' }
  | { readonly face: 'trigger' }
  | { readonly face: 'send' }
  | { readonly face: 'none' }
  | { readonly face: 'cancel'; readonly order: string; readonly state: 'ready' | 'waiting' | 'cancelling' }

interface PrimaryFacts {
  /** The account's «اجرای پلن از ژورنال». */
  readonly enabled: boolean
  readonly plan: { readonly trigger_required: 1 | null; readonly triggered_at: string | null }
  readonly newest: Pick<ExecutorOrder, 'id' | 'status' | 'cancel_id'> | null
}

export function primaryFaceOf({ enabled, plan, newest }: PrimaryFacts): PrimaryFace {
  if (!enabled) return { face: 'record' }
  if (newest?.status === 'FILLED') return { face: 'none' }
  if (newest?.status === 'SENT') return { face: 'cancel', order: newest.id, state: 'waiting' }
  if (newest?.status === 'PLACED') return { face: 'cancel', order: newest.id, state: newest.cancel_id === null ? 'ready' : 'cancelling' }
  if (awaitsTrigger(plan)) return { face: 'trigger' }
  return { face: 'send' }
}
