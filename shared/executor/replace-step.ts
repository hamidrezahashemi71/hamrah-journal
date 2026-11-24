import type { Dealt } from '../plan-lapse.ts'
import type { ExecutorOrder } from '../schemas/executor-order.ts'

/**
 * **A live order's conditions changed by one press — what comes next** (UX-11 item 11, his ruling of 2026-11-19 13:20:
 * "one press cancels the live order and sends the same plan again with the new conditions; no OrderModify, the EA
 * untouched"; UX-11A2, D-1036). Pure: `server/executor/replace.ts` cancels the order and asks this on every look at its
 * row until an answer comes or the wait ends.
 *
 * - **Sent again only once the order is gone and nothing of it filled.** REMOVED (his cancel answered) or EXPIRED (its
 *   time ran out meanwhile) — and **a read of the day's deals made after that end** names none of it: the EA answers an
 *   end from the order's state, never from a part fill made while it was off (D-718, the lapse rule's M1, D-1030). With
 *   no such read yet, it waits (`wait-read`) — never sent on a guess. In the simulator, paused, the clock stands and no
 *   read is ever later: the wait ends, and says it was the read it waited for, not MetaTrader's answer.
 * - **Never after a fill**: FILLED, or a deal naming the order — nothing is sent again (S7's own rule).
 * - **The cancel refused** (the EA's answer to the CANCEL) while the order is still placed: it stands as it was; nothing is
 *   sent. Ended meanwhile all the same — its time ran out — it is gone, and judged as any end.
 * - **What "a read after its end" is** (the reviewer's M2 on D-1036, closed by DEALS-1, D-1048): `dealt.dealsAtMs` is the
 *   moment the deals read was asked for, never the judging's; the guard reads again after every executor-order end
 *   (`deals-cache.ts`), so a part fill closed at exactly zero net — balance and positions unchanged — is in the read
 *   this waits for. S7's resend and the lapse rule compare the same instant, strictly.
 * - Any other answer after PLACED is not one the EA gives; it is not read as an end — nothing is sent.
 * - **His second «لغو سفارش» stops it** (EXEC-CANCEL-1, data-integrity-reviewer's MAJOR 3): the face opens again 15 s
 *   after an unanswered cancel, while this waits up to 30 s; once the row holds a cancel that is not the one the replace
 *   wrote, the order's end is his cancel's, not the change's — nothing is sent again (`stop`).
 */
export type ReplaceStep =
  | { readonly step: 'wait' }
  | { readonly step: 'wait-read' }
  | { readonly step: 'send' }
  | { readonly step: 'filled' }
  | { readonly step: 'cancel-refused'; readonly code: NonNullable<ExecutorOrder['cancel_refusal']>; readonly retcode: number | null }
  | { readonly step: 'stop' }

type Watched = Pick<ExecutorOrder, 'status' | 'cancel_id' | 'cancel_refusal' | 'cancel_retcode' | 'order_ticket' | 'updated_at'>

/** `cancelId` — the cancel the replace wrote; the row holding another is his second press. */
export function replaceStepOf(order: Watched, dealt: Dealt | null, cancelId: string | null): ReplaceStep {
  const named = order.order_ticket !== null && dealt?.tickets.has(order.order_ticket) === true
  if (order.status === 'FILLED' || named) return { step: 'filled' }
  if (order.cancel_id !== cancelId) return { step: 'stop' }
  if (order.status === 'PLACED') {
    return order.cancel_refusal === null ? { step: 'wait' } : { step: 'cancel-refused', code: order.cancel_refusal, retcode: order.cancel_retcode }
  }
  // Ended — whatever became of the cancel (the reviewer's m4: an EXPIRED with a refused cancel is gone, not standing).
  if (order.status !== 'REMOVED' && order.status !== 'EXPIRED') return { step: 'stop' }
  // Its end is on the row since `updated_at`: a deals read from before it cannot speak for a part fill (M1).
  return dealt !== null && dealt.dealsAtMs > Date.parse(order.updated_at) ? { step: 'send' } : { step: 'wait-read' }
}
