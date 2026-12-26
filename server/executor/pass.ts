import { isLastRefusal, triesSaidOf, type JournalReason } from '../../shared/executor/cancel-retry.ts'
import {
  ackFileOf, CANCEL_REFUSAL_CODES, type CancelRefusalCode,
} from '../../shared/executor/protocol.ts'
import { parseAck } from '../../shared/executor/protocol-read.ts'
import { awaitsDayGate, isLive, isLiveAt, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { getCard } from '../repository/cards.ts'
import { keptRetcodeOf, markCancelRefused } from '../repository/executor-cancels.ts'
import { applyAck, listAwaitingAnswers } from '../repository/executor-orders.ts'
import { listHalvesMaybeWaiting } from '../repository/executor-parts.ts'
import { getClosure } from '../repository/plan-closures.ts'
import { owedACancel } from './cancel-parts.ts'
import { NoBrokerClock, writeCancel } from './cancel.ts'
import { dayReasonOf, orderReasonOf, standsNow } from './day-reason.ts'
import { followChart } from './follow-chart.ts'
import { announceRefusals, type RefusedCancel } from './refused-notice.ts'
import { retryRefused } from './retry-pass.ts'
import type { ExecutorDeps } from './service.ts'
import { createSettlePass } from './settle-pass.ts'

/**
 * **The executor's pass** (EXEC-1 items 5 and 6) — run by the server's one loop on every tick, at the recorder files'
 * cadence, whether or not a guard runs. It has no timer of its own (`timer-confinement.test.ts`). Three things, each
 * only over the orders that are live:
 *
 * 1. **The EA's answers, in order.** For each live order, `ack-<login>-<id>-<n>.txt` from `n = last + 1` up: each is
 *    applied only onto the row whose last is `n − 1`; a missing, partial or malformed file stops the reading of that
 *    order until a later tick — an answer is never skipped, and none is applied twice. An end (FILLED, REMOVED,
 *    EXPIRED, REFUSED, WOULD_PLACE) is the last: nothing after it is read. Its plan's chart mark follows a placement
 *    and an unfilled end (`followChart`, UX-11 item 2).
 * 2. **A plan closed means its order goes** (E-3): deleted, withdrawn, closed by the broker or marked missed → CANCEL —
 *    at any age (UX-10C, M7); only E-6's removals keep `isLiveAt`'s window. So does a half his «لغو سفارش» met before the EA had
 *    placed it: its other half holds his cancel, and this one takes its own (D-1239).
 * 3. **E-6: a red day gate removes them all** — R1's limit, R6 at its max, the mood gate, R9's room below an order's
 *    risk, his «پایان روز» → one CANCEL_ALL with that reason, once per order — but R6 leaves a waiting half standing while
 *    its other half is an open position (D-1242), and the rest then go one CANCEL each. **Silent** (owner, 2026-10-23): no
 *    `alert_events` row, no toast, no Telegram — the plan card says which rule removed it. A judging older than three
 *    ticks reads nothing as red: an unread day is not a red one, so nothing is removed on a guess.
 *
 * A failure is reported and the rest of the tick goes on; the next tick tries again (a cancel is marked only once its
 * file is in place, `writeCancel`). **A cancel that cannot be written for want of the broker's clock is said once per
 * order** while that lasts (D-1146) — as a closed plan's old order with no token is not thrown every tick — and still tried
 * every tick, so it is written the first tick after a clock is measured; an order not met so in a tick is forgotten, and
 * said again if it is.
 *
 * **A refused cancel is said on the desktop, once** (EXEC-CANCEL-1, D-1090; his rulings of 2026-11-23 14:34 and 14:38): any
 * cancel's — his, a closed plan's, E-6's — each leaves an order the journal meant to remove; one window per moment, naming
 * its orders still placed (`announceRefusals`). E-6's removals themselves stay silent.
 *
 * 4. **The journal's own refused cancel is tried again** (EXEC-CANCEL-2, D-1100; his answers of 2026-11-24 15:10): four tries
 *    in all, at about +15, +45 and +105 s, each a new CANCEL naming its one order (`retry-pass.ts`, `retryJournalCancel`) —
 *    only while the journal still has a reason now (a plan still closed, a day still stopped by a fresh judging; Q2 = A),
 *    never on silence, never his. Its window comes only with the last refusal of the chain, or at once for a code no try can
 *    change (`isLastRefusal`). No timer of its own: the tries are this tick's.
 *
 * 5. **A send MetaTrader answered unclearly is settled** (EXEC-SENT-1, D-1104; `settle-pass.ts`) — once the tick's answers are
 *    read, so an answer always wins, and before every cancel below, so an order found waiting is this very tick's to remove
 *    when its plan is closed or its day stopped.
 */
export interface ExecutorPass {
  tick(): void
}

export function createExecutorPass(deps: ExecutorDeps & { readonly report?: (cause: unknown) => void }): ExecutorPass {
  const report = deps.report ?? console.error
  const follow = (order: ExecutorOrder, status: ExecutorOrder['status']): void => { followChart(deps.db, order, status, report) }
  const settle = createSettlePass({ ...deps, report, follow })
  /** The orders whose cancel was last said to wait for the broker's clock — said again only once forgotten (D-1146). */
  let unclockedSaid = new Set<string>()

  function readAnswers(order: ExecutorOrder, at: string): void {
    for (let n = order.last_ack_n + 1; ; n += 1) {
      const text = deps.files.read(ackFileOf(order.login, order.id, n))
      const ack = text === null ? null : parseAck(text)
      if (ack?.id !== order.id || !applyAck(deps.db, order.id, n, ack, at)) return
      follow(order, ack.status)
      if (!isLive(ack.status)) return // an end is the last answer: nothing after FILLED, REMOVED, EXPIRED or REFUSED
    }
  }

  /**
   * A cancel's refusal, kept — and handed on only when this read wrote it (once per refusal, D-1090), saying whether it is
   * the last of its chain (D-1100). With no token no try can be written: the refusal is said now, as if it were the last.
   */
  function readCancelAnswer(order: ExecutorOrder, at: string, tokenSet: boolean): RefusedCancel | null {
    if (order.cancel_id === null || order.cancel_refusal !== null) return null
    const text = deps.files.read(ackFileOf(order.login, order.cancel_id, 1))
    const ack = text === null ? null : parseAck(text)
    if (ack?.id !== order.cancel_id || ack.status !== 'REFUSED' || ack.reason === null) return null
    if (!(CANCEL_REFUSAL_CODES as readonly string[]).includes(ack.reason)) return null
    const code = ack.reason as CancelRefusalCode
    // MetaTrader's code is kept with a SEND_FAILED (0083) — 10031 is no connection to the broker, not the broker refusing.
    if (markCancelRefused(deps.db, order.cancel_id, code, ack.code, at) === 0) return null
    const written = { ...order, cancel_refusal: code, cancel_retcode: keptRetcodeOf(code, ack.code) }
    return { cancelId: order.cancel_id, code, retcode: written.cancel_retcode, atBroker: ack.at_broker, last: isLastRefusal(written) || !tokenSet, tries: triesSaidOf(written) }
  }

  function planClosed(order: ExecutorOrder): boolean {
    if (order.plan_card_id === null) return true // destroyed for good: its row stays, naming no plan (M6)
    const plan = getCard(deps.db, order.plan_card_id)
    return plan === null || plan.deleted_at !== null || plan.missed_at !== null || getClosure(deps.db, plan.id) !== null
  }

  /** E-6: the day's reading for these orders (`day-reason.ts` — the same one the guard's status is lent, D-1147), then the cancel. */
  function dayGate(accountId: string, login: number, orders: readonly ExecutorOrder[], instant: Date): void {
    const reason = dayReasonOf(deps, accountId, orders, instant)
    if (reason === null) return
    // A CANCEL_ALL takes every order the EA holds: beside a half that stands — whatever its own row says — each goes by its name.
    const beside = reason === 'GATE_R6' && listHalvesMaybeWaiting(deps.db, accountId, login).some((one) => standsNow(deps, one))
    if (!beside) {
      writeCancel(deps, login, orders, reason, 'all')
      return
    }
    for (const order of orders) {
      const own = orderReasonOf(deps, order, orders, instant)
      if (own !== null) writeCancel(deps, login, [order], own, 'one')
    }
  }

  /**
   * The reason the journal has NOW to remove this order (Q2 = A), judged as its first cancels are — its plan closed, or the
   * day stopped as E-6 reads it (a half R6 leaves standing has none, D-1242): R9's room against the account's live orders with this one (commit B reviewer's minor 2).
   */
  function reasonNowOf(order: ExecutorOrder, instant: Date): JournalReason | null {
    if (planClosed(order)) return 'PLAN_CLOSED'
    const others = listAwaitingAnswers(deps.db).filter((one) => one.account_id === order.account_id && one.id !== order.id && isLiveAt(one, instant.getTime()))
    return orderReasonOf(deps, order, [order, ...others], instant)
  }


  return {
    tick() {
      const instant = deps.now()
      const at = instant.toISOString()
      const refused: RefusedCancel[] = []
      // A cancel's failure for want of the clock, said only for an order not said already; any other failure as before.
      const unclocked = new Set<string>()
      const failed = (cause: unknown): void => {
        if (!(cause instanceof NoBrokerClock)) {
          report(cause)
          return
        }
        const fresh = cause.orderIds.some((id) => !unclockedSaid.has(id) && !unclocked.has(id))
        for (const id of cause.orderIds) unclocked.add(id)
        if (fresh) report(cause)
      }
      // Read once a tick, before the answers: a cancel that cannot be written is neither tried nor thrown every tick (the
      // reviewer's minor 2) — and a read that throws counts as none, reported, so the answers are still read.
      let tokenSet = false
      try {
        tokenSet = deps.token.read() !== null
      } catch (cause: unknown) {
        report(cause)
      }
      for (const order of listAwaitingAnswers(deps.db)) {
        try {
          readAnswers(order, at)
          const refusal = readCancelAnswer(order, at, tokenSet)
          if (refusal !== null) refused.push(refusal)
        } catch (cause: unknown) {
          report(cause)
        }
      }
      // Once every live order's answers of the tick are read: an order a CANCEL_ALL removed meanwhile is not named (R11).
      announceRefusals(deps, refused, report)
      settle(instant)
      // The journal's own refused cancels whose next try is due — after the answers, before any first cancel (D-1100).
      if (tokenSet) retryRefused(deps, (order) => reasonNowOf(order, instant), instant, failed)
      // Not yet cancelled, at any age (UX-10C, M7: an order whose end never came may still be in MetaTrader). A SENT one is
      // skipped by `writeCancel` until its PLACED answer (M2).
      const unended = listAwaitingAnswers(deps.db).filter((order) => order.cancel_id === null)
      // Past the window only with a token: an old row whose cancel cannot be written is not thrown again every tick
      // (data-integrity-reviewer's minor 2) — inside it, a missing token is reported as before.
      for (const order of unended) {
        try {
          if (!tokenSet && !isLiveAt(order, instant.getTime())) continue
          if (planClosed(order)) writeCancel(deps, order.login, [order], 'PLAN_CLOSED', 'one', 'any-age')
          else if (owedACancel(deps.db, order)) writeCancel(deps, order.login, [order], 'OWNER', 'one', 'any-age')
        } catch (cause: unknown) {
          failed(cause)
        }
      }
      const byAccount = new Map<string, ExecutorOrder[]>()
      for (const order of listAwaitingAnswers(deps.db).filter((one) => awaitsDayGate(one, instant.getTime()))) {
        byAccount.set(`${order.account_id}|${String(order.login)}`, [...(byAccount.get(`${order.account_id}|${String(order.login)}`) ?? []), order])
      }
      for (const [key, orders] of byAccount) {
        const [accountId = '', login = '0'] = key.split('|')
        try {
          dayGate(accountId, Number(login), orders, instant)
        } catch (cause: unknown) {
          failed(cause)
        }
      }
      unclockedSaid = unclocked
    },
  }
}
