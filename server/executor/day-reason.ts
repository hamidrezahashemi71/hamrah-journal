import type { JournalReason } from '../../shared/executor/cancel-retry.ts'
import { moodGateClosed, redDayGate, redGateBesideR6, standsAtR6, tradesToday } from '../../shared/executor/day-gates.ts'
import { risksOfSends } from '../../shared/executor/order-pairs.ts'
import { JUDGED_FRESH_MS } from '../../shared/executor/send-gates.ts'
import type { DayGate } from '../../shared/live-guard/status.ts'
import { awaitsDayGate, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getAccount } from '../repository/accounts.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { listAwaitingAnswers } from '../repository/executor-orders.ts'
import { otherHalfOf } from '../repository/executor-parts.ts'

/** What E-6's reading of the day reads: the ledger, and the guard's latest judging as the executor keeps it. */
export interface DayReasonDeps {
  readonly db: Db
  readonly judgedOf: (accountId: string) => JudgedDay | null
}

/**
 * **E-6's reading of the day for these orders** (EXEC-1 item 6) — moved out of `pass.ts` whole, unchanged, so the guard's
 * status can be lent the same verdict (GUARD-READ-1, D-1147): the first red gate by a fresh judging (R1's limit, R6 at its
 * most, the mood gate, R9's room below an order's risk — a two-target send's halves as one, D-1238 —, his «پایان روز»), or his «پایان روز» alone without one — or none. A
 * judging older than three ticks reads nothing as red: an unread day is not a red one. It reads; it writes nothing.
 */
export function dayReasonOf(deps: DayReasonDeps, accountId: string, orders: readonly ExecutorOrder[], instant: Date): JournalReason | null {
  return readDay(deps, accountId, orders, instant, redDayGate)
}

/**
 * **E-6's reason to remove this one order** (D-1242) — the day's own, but for a waiting half whose other half is an open position:
 * R6 at its most leaves it standing (`standsAtR6`), and any other red gate still removes it. `orders` is the set the day is read
 * over, this one in it.
 */
export function orderReasonOf(deps: DayReasonDeps, order: ExecutorOrder, orders: readonly ExecutorOrder[], instant: Date): JournalReason | null {
  const reason = dayReasonOf(deps, order.account_id, orders, instant)
  return reason === 'GATE_R6' && standsNow(deps, order) ? readDay(deps, order.account_id, orders, instant, redGateBesideR6) : reason
}

/** Whether R6 leaves this order standing, by the latest judging — asked only once that judging has read R6 as red. */
export function standsNow(deps: DayReasonDeps, order: ExecutorOrder): boolean {
  const judged = deps.judgedOf(order.account_id)
  const other = order.part === null ? null : otherHalfOf(deps.db, order.id)
  return judged !== null && other !== null && standsAtR6(judged, other)
}

function readDay(deps: DayReasonDeps, accountId: string, orders: readonly ExecutorOrder[], instant: Date, gate: typeof redDayGate): JournalReason | null {
  const account = getAccount(deps.db, accountId)
  if (account === null) return null
  const today = headerCallDay(deps.db, account, instant)
  const dayEnded = today !== null && getDayEnd(deps.db, accountId, today) !== null
  const judged = deps.judgedOf(accountId)
  const fresh = judged !== null && judged.accountId === accountId && instant.getTime() - judged.atMs <= JUDGED_FRESH_MS
  const reason = fresh ? gate(judged, dayEnded, risksOfSends(orders)) : dayEnded ? 'DAY_END' : null
  return reason === 'OWNER' ? null : reason
}

/**
 * **"Is the day stopped?", as E-6 would answer it now — lent to the guard's status** (GUARD-READ-1 G1, D-1147; the plan's
 * §3.7, "the one source of stopped"). The same `dayReasonOf` over E-6's own set of orders — the account's live orders still
 * awaiting the day gate (`awaitsDayGate`, as the pass groups them; data-integrity-reviewer's note on delta 1) — said as the
 * page says it: R6 with its count and his most, R29 with the mood that holds. Read only: nothing is written, sent or
 * cancelled; the pass's own E-6 is untouched and still judges every order. Null: the day is not stopped by E-6's reading —
 * with no fresh judging, only his «پایان روز» stops it.
 */
export function dayGateOf(deps: DayReasonDeps, accountId: string, instant: Date): DayGate | null {
  const orders = listAwaitingAnswers(deps.db).filter((order) => order.account_id === accountId && awaitsDayGate(order, instant.getTime()))
  const reason = dayReasonOf(deps, accountId, orders, instant)
  const judged = deps.judgedOf(accountId)
  if (reason === 'GATE_R6') {
    const trades = judged === null ? null : tradesToday(judged)
    return trades === null || trades.n === null ? null : { rule: 'R6', n: trades.n, max: trades.max }
  }
  if (reason === 'GATE_R29') {
    const mood = judged === null ? null : moodGateClosed(judged)
    return mood === null ? null : { rule: 'R29', mood }
  }
  return reason === null || reason === 'PLAN_CLOSED' ? null : SAID[reason]
}

/** The reasons said with nothing beside them — R6's and R29's carry their figures above. */
const SAID: Readonly<Record<'GATE_R1' | 'GATE_R9' | 'DAY_END', DayGate>> = { GATE_R1: { rule: 'R1' }, GATE_R9: { rule: 'R9' }, DAY_END: { rule: 'DAY_END' } }
