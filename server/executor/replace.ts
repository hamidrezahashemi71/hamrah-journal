import type { ConditionVerdict } from '../../shared/executor/cancel-conditions.ts'
import type { CancelWhen } from '../../shared/executor/protocol.ts'
import { replaceStepOf } from '../../shared/executor/replace-step.ts'
import type { SendVerdict } from '../../shared/executor/send-gates.ts'
import type { SendConditions } from '../../shared/schemas/exec-send.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { getCard } from '../repository/cards.ts'
import { getExecutorOrder, listOrdersOfPlan } from '../repository/executor-orders.ts'
import { dealtOfJudged } from './day-facts.ts'
import type { BadLevel } from './send-conditions.ts'
import { cancelByOwner } from './cancel.ts'
import { HALF_REFUSED, refusedForParts } from './send-parts.ts'
import { preflight, send, type ExecutorDeps, type PressReads, type Refused } from './service.ts'

/**
 * **A live order's cancel conditions changed — one press that cancels it and sends the same plan again** (UX-11 item
 * 11, his ruling of 2026-11-19 13:20: "no OrderModify, the EA untouched, no recompile"; UX-11A2, D-1036). The server
 * does both halves, so the press does not hang on the browser:
 *
 * 1. **Judged as a send, now** — every gate S1–S10 and his conditions, with this order set aside as if it had ended (S7
 *    would otherwise refuse the plan for it). A ✖ refuses here, and **nothing is written: the order stays live**.
 * 2. **His cancel**, `reason=OWNER` on the wire (the EA's reasons are a fixed list) — the same writer «لغو سفارش» uses.
 * 3. **Its end awaited in the ledger**, which the loop's pass writes from the EA's answers (~6 s while both run), for at
 *    most `maxMs`; each look asks `replaceStepOf`: sent again only once the order is REMOVED or EXPIRED and a deals read
 *    made after that end names none of it — never after a fill, never on a refused cancel.
 * 4. **The same plan sent again**, every gate judged anew, with the time he chose fixed at step 1 as one broker instant,
 *    the price side judged at step 1 required again, and the new row naming the order it replaced (`replaces`, 0078).
 *
 * **MetaTrader's waiting list is read at both halves** (`readsOf`, RISK-FRAME-1 session 2, D-1209): step 1 judges by the read
 * made at the press, step 4 by one made after the wait — a snapshot gone in between refuses the second send, never passes it.
 *
 * A wait that ends says what it waited for: MetaTrader's answer to the cancel (`no-answer` — the order may still be live),
 * or a deals read after the order's end (`no-read` — the order is gone; the simulator paused never reads one later).
 * **A process that dies mid-wait** (a restart, a release) leaves the cancel written and marked and nothing sent: the pass
 * reads its REMOVED on the next start, the plan is open with no live order, its line says «لغو: به دستور شما» (no later
 * order names it), and the lapse rule closes it fifteen minutes on unless he sends it again.
 *
 * Every outcome but the first and `no-answer` leaves the plan with no live order, and says so — what the dialog's line says
 * before the press. The wait is the one timer outside the loop, bounded and inside his one request (`timer-confinement`).
 */
export interface ReplaceWait {
  readonly pollMs: number
  readonly maxMs: number
}

export const REPLACE_WAIT: ReplaceWait = { pollMs: 500, maxMs: 30_000 }
/** The press's margin on the minimum time: its whole wait, in whole minutes (data-integrity-reviewer's M1). */
const reserveOf = (wait: ReplaceWait): number => Math.ceil(wait.maxMs / 60_000) * 60

export type ReplaceOutcome =
  | { readonly outcome: 'sent'; readonly order: ExecutorOrder }
  | { readonly outcome: 'second-refused'; readonly verdict: SendVerdict; readonly conditions: ConditionVerdict }
  | { readonly outcome: 'filled' }
  | { readonly outcome: 'cancel-refused'; readonly code: NonNullable<ExecutorOrder['cancel_refusal']>; readonly retcode: number | null }
  | { readonly outcome: 'no-answer' }
  | { readonly outcome: 'no-read' }
  /** The cancel was written, then something went wrong before a second send — nothing was sent. */
  | { readonly outcome: 'not-sent' }

/**
 * The order a change applies to: placed, no cancel written, its plan's newest — anything else is no live order of his. A
 * half of a two-target send is refused by the ORDER's own `part` (D-1238): its plan may have been edited to one target since. A
 * spent cancel is still a cancel here (EXEC-CANCEL-1): «تغییر شرط‌های لغو» stays hidden; he cancels again from the face.
 */
function replaceable(deps: ExecutorDeps, orderId: string): { readonly order: ExecutorOrder; readonly planId: string } | Refused {
  const order = getExecutorOrder(deps.db, orderId)
  if (order === null) return { refused: 'not-found' }
  const planId = order.plan_card_id
  if (planId === null || order.status !== 'PLACED' || order.cancel_id !== null) return { refused: 'not-live' }
  if (order.part !== null) return HALF_REFUSED
  return listOrdersOfPlan(deps.db, planId)[0]?.id === order.id ? { order, planId } : { refused: 'not-live' }
}

/** The dialog's read: every gate and condition of the send that would replace this order. Writes nothing. */
export function replacePreview(deps: ExecutorDeps, orderId: string, input: SendConditions, reads: PressReads, wait: ReplaceWait = REPLACE_WAIT): ReturnType<typeof preflight> | Refused {
  const target = replaceable(deps, orderId)
  if ('refused' in target) return target
  return refusedForParts(getCard(deps.db, target.planId)) ?? preflight(deps, target.planId, input, reads, { setAside: target.order.id, reserveSeconds: reserveOf(wait) })
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

export async function replaceOrder(
  deps: ExecutorDeps, orderId: string, input: SendConditions, readsOf: () => Promise<PressReads>, wait: ReplaceWait = REPLACE_WAIT,
): Promise<ReplaceOutcome | Refused | BadLevel> {
  const reads = await readsOf()
  // From here to the cancel nothing is awaited: the judging and the cancel are one step.
  const target = replaceable(deps, orderId)
  if ('refused' in target) return target
  const { order, planId } = target
  // Filled in part already, by a deal the guard read: nothing to change, and nothing written (the reviewer's m5).
  if (order.order_ticket !== null && dealtOfJudged(deps.judgedOf(order.account_id))?.tickets.has(order.order_ticket) === true) return { outcome: 'filled' }
  const parted = refusedForParts(getCard(deps.db, planId)) // before the cancel: the second send would refuse it
  if (parted !== null) return parted
  const judged = preflight(deps, planId, input, reads, { setAside: order.id, reserveSeconds: reserveOf(wait) })
  if (judged === null) return { refused: 'not-found' }
  if ('bad' in judged) return judged
  const { verdict, conditions } = judged
  const expiry = conditions.expiry_unix
  if (!verdict.sendable || !conditions.sendable || expiry === null || (input.cancel_price !== undefined && conditions.cancel === null)) {
    return { refused: 'gates', verdict, conditions }
  }
  const cancelled = cancelByOwner(deps, order)
  if (!Array.isArray(cancelled)) return cancelled
  // Its own cancel, read in the same synchronous step: the wait stops once the row holds another — his second press (D-1087).
  const cancelId = getExecutorOrder(deps.db, order.id)?.cancel_id ?? null
  try {
    return await afterCancel(deps, order, planId, input, readsOf, wait, { expiry, when: conditions.cancel?.when ?? null, cancelId })
  } catch (cause: unknown) {
    // The cancel is written: whatever failed after it, nothing was sent, and the answer says so (the reviewer's m2).
    console.error(cause)
    return { outcome: 'not-sent' }
  }
}

async function afterCancel(
  deps: ExecutorDeps, order: ExecutorOrder, planId: string, input: SendConditions, readsOf: () => Promise<PressReads>, wait: ReplaceWait,
  judged: { readonly expiry: number; readonly when: CancelWhen | null; readonly cancelId: string | null },
): Promise<ReplaceOutcome> {
  let waited: 'no-answer' | 'no-read' = 'no-answer'
  for (let look = 0; look * wait.pollMs < wait.maxMs; look += 1) {
    await sleep(wait.pollMs)
    const now = getExecutorOrder(deps.db, order.id)
    if (now === null) return { outcome: 'not-sent' }
    const step = replaceStepOf(now, dealtOfJudged(deps.judgedOf(now.account_id)), judged.cancelId)
    if (step.step === 'wait' || step.step === 'wait-read') {
      waited = step.step === 'wait' ? 'no-answer' : 'no-read'
      continue
    }
    if (step.step === 'filled') return { outcome: 'filled' }
    if (step.step === 'cancel-refused') return { outcome: 'cancel-refused', code: step.code, retcode: step.retcode }
    if (step.step === 'stop') return { outcome: 'not-sent' }
    // Read again after the wait — the Bid only for a price cancel (the route's own rule), MetaTrader's waiting list always.
    const again = send(deps, planId, input.cancel_price === undefined ? {} : { cancel_price: input.cancel_price }, await readsOf(), {
      time: { by: 'at', broker_unix: judged.expiry }, expectWhen: judged.when, replaces: order.id,
    })
    if (!('refused' in again)) return { outcome: 'sent', order: again }
    // Refused at the second send for any reason — its rows where the gates gave them (the reviewer's m3).
    return again.refused === 'gates' ? { outcome: 'second-refused', verdict: again.verdict, conditions: again.conditions } : { outcome: 'not-sent' }
  }
  return { outcome: waited }
}
