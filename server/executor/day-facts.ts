import { isNotPlaced, ownOrdersOf, type OwnOrders } from '../../shared/executor/plan-orders.ts'
import { JUDGED_FRESH_MS, type SendFacts } from '../../shared/executor/send-gates.ts'
import { isDoubt, markFreeAfter } from '../../shared/executor/settle.ts'
import type { Dealt } from '../../shared/plan-lapse.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { clockUnixOf } from '../../shared/day-pause/rule.ts'
import { dayEdgeOf, headerCallDay } from '../http/account-broker-day.ts'
import { endsKeyOf, type EndsMark, type JudgedDay } from '../live/judged-day.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { pauseInForceAt } from '../repository/day-pauses.ts'
import type { ExecutorDeps } from './service.ts'
import { settleReadOf } from './settle-facts.ts'

/**
 * **What the day says, for any plan of the account** — the part of the facts that is not the plan, the send dialog's
 * and the plan form's alike (PLAN-2 item 3, D-765): one reading, so the two moments cannot read two different days.
 */
export function dayFactsOf(deps: ExecutorDeps, account: Account, judged: JudgedDay | null, instant: Date): Omit<SendFacts, 'plan' | 'live' | 'heartbeat' | 'login' | 'switchOn' | 'tokenSet' | 'pendings'> {
  const today = headerCallDay(deps.db, account, instant)
  return {
    today,
    judged: judged === null ? null : { facts: judged.facts, evaluation: judged.evaluation, deals: judged.deals },
    accountRrMinHundredths: account.rr_min_hundredths,
    dayEnded: today !== null && getDayEnd(deps.db, account.id, today) !== null,
    paused: pausedAt(deps, account, instant),
    commissionFallback: deps.commissionFallback ?? null,
  }
}

/**
 * **S6's pause** (PAUSE-1, D-1121): the account's pause in force at the instant — its end on the day's own clock, null for
 * «تا خودم ادامه دهم» (S6 says "until you resume"). Read here only: `redDayGate` and the cancel retries (`pass.ts`) read
 * `day_ends` alone, so a pause cancels no order and is no reason to retry one.
 */
function pausedAt(deps: ExecutorDeps, account: Account, instant: Date): SendFacts['paused'] {
  const pause = pauseInForceAt(deps.db, account.id, instant.toISOString())
  if (pause === null) return null
  const edge = pause.span === 'TIMED' ? dayEdgeOf(deps.db, account, instant) : null
  return { until_broker_unix: edge === null ? null : clockUnixOf(edge.clock, Date.parse(pause.ends_at)) }
}

/**
 * The `ORDER:<n>` of every deal a judging read, and when that read was asked for — what S7 reads as "filled, whatever its
 * row says" (D-1013, M-B), lent to the lapse rule (D-1030) and the change of conditions (D-1036). **The read's own moment,
 * never the judging's** (DEALS-1, D-1048): the read is kept until something happens, the judging is every tick. **Null
 * when not known**: no judging, or one whose deals read failed — never an empty set standing for "none" (M1 on D-1030).
 */
export function dealtOfJudged(judged: Pick<JudgedDay, 'deals' | 'dealsAtMs'> | null | undefined): Dealt | null {
  if (judged === null || judged === undefined || judged.dealsAtMs === null) return null
  return { tickets: new Set(judged.deals.map((deal) => `ORDER:${String(deal.order)}`)), dealsAtMs: judged.dealsAtMs }
}

/** What S7 reads of each order: `ownOrdersOf`'s fields, when its row last moved — its end, once it ended — and its decision. */
type OwnOrder = Parameters<typeof ownOrdersOf>[0][number] & Pick<ExecutorOrder, 'updated_at' | 'id' | 'login' | 'settled_at'>

/**
 * **S7's own orders at a send** (UX-9, D-1013) — `ownOrdersOf` over the deals of the guard's read, and then **an end
 * MetaTrader held is trusted only against a read made strictly after it** (DEALS-1, D-1048; the lapse rule's M1 and the
 * change of conditions' rule, now S7's too): the EA answers REMOVED or EXPIRED from the order's state, never from a part
 * fill made while it was off (D-718). Until such a read, or with none, S7 says the day is not read (`no-facts`, S3–S6's
 * own words) — never a resend on deals read before the end. An order MetaTrader held is one with a ticket: once
 * `ownOrdersOf` frees the plan, every such row is REMOVED or EXPIRED.
 *
 * **And a doubt settled not placed frees its plan only on a read after the decision without its mark** (EXEC-SENT-1,
 * D-1102; data-integrity-reviewer B1, Q2 = A) — `markFreeAfter`, pure on that read itself, never on whether a pass has
 * seen it: the passes run before the guard's read each tick, so a read holding the mark may be up to 5 s old before any
 * pass turns the row over. Until then S7 says `settle-read`.
 */
export function ownOrdersOfJudged(orders: readonly OwnOrder[], judged: Pick<JudgedDay, 'deals' | 'dealsAtMs' | 'ordersRead'> | null): OwnOrders {
  const dealt = dealtOfJudged(judged)
  const own = ownOrdersOf(orders, dealt?.tickets ?? new Set())
  if (!own.pass) return own
  const unread = (order: OwnOrder): boolean => order.order_ticket !== null && (dealt === null || dealt.dealsAtMs <= Date.parse(order.updated_at))
  if (orders.some(unread)) return { pass: false, reason: { key: 'no-facts' } }
  const read = settleReadOf(judged)
  return orders.some((order) => isNotPlaced(order) && !markFreeAfter(order, read)) ? { pass: false, reason: { key: 'settle-read' } } : own
}

/**
 * **An order the ledger calls REFUSED that may be in MetaTrader all the same** (EXEC-SENT-1, D-1103; data-integrity-reviewer's
 * M2) — an unsettled doubt, at any age (S2's reasoning: an orphan on a DAY or GTC symbol outlives any window), or one
 * settled not placed that no read has freed (`markFreeAfter`, the very rule its own plan is freed by, on the read itself:
 * B1). An either/or alternative is not sent while one stands, as while an order is SENT or PLACED.
 */
export function mayBeInMetaTrader(order: OwnOrder, judged: Pick<JudgedDay, 'deals' | 'dealsAtMs' | 'ordersRead'> | null): boolean {
  return isDoubt(order) || (isNotPlaced(order) && !markFreeAfter(order, settleReadOf(judged)))
}

/**
 * **A judging as its readers may take it** (DEALS-1, D-1048): its deals read answers for the ends it followed, and no
 * more — once an executor order has ended since (another count or latest end in the ledger), it is no read of after that
 * end (`dealsAtMs: null`): S7, the lapse rule and a change of conditions wait for the one read the end forces, while the
 * day's figures stay. A count, not a stamp, says it: on a clock that stands, a later end can share the read's minute.
 */
export function answering(judged: JudgedDay | null, ends: EndsMark): JudgedDay | null {
  return judged === null || judged.dealsEnds === endsKeyOf(ends) ? judged : { ...judged, dealsAtMs: null }
}

/** The guard's judging of the account, when it is its own and fresh — `JUDGED_FRESH_MS`; null otherwise. */
export function freshJudged(deps: ExecutorDeps, accountId: string, instant: Date): JudgedDay | null {
  const judged = deps.judgedOf(accountId)
  return judged !== null && judged.accountId === accountId && instant.getTime() - judged.atMs <= JUDGED_FRESH_MS ? judged : null
}
