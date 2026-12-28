import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerNowUnix, utcOfBrokerUnix } from '../../shared/broker-day.ts'
import type { CancelTimeChoice, ConditionVerdict } from '../../shared/executor/cancel-conditions.ts'
import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { formatRequest, lotsTextOf, priceTextOf, requestFileOf, type CancelWhen, type PlaceRequest } from '../../shared/executor/protocol.ts'
import { sendGates, type CommissionFallback, type SendFacts, type SendVerdict } from '../../shared/executor/send-gates.ts'
import type { PresentQuote } from '../../shared/quote.ts'
import type { ChartLevelLines, SendConditions } from '../../shared/schemas/exec-send.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { hasTwoParts } from '../../shared/schemas/plan-parts.ts'
import { riskOfHalves } from '../../shared/executor/parts-gate.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getAccount } from '../repository/accounts.ts'
import { getCard } from '../repository/cards.ts'
import { getInstrument } from '../repository/instruments.ts'
import { insertExecutorOrder, listOrdersOfPlan, listUnendedOrders, markUnsent } from '../repository/executor-orders.ts'
import { listSettleRows } from '../repository/executor-settles.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { setPlanLevelLines } from '../repository/plan-chart.ts'
import { awaitsTrigger } from '../../shared/plan-trigger.ts'
import { freshId } from './cancel.ts'
import { getSetupInUse } from '../repository/setups.ts'
import { dayFactsOf, freshJudged, mayBeInMetaTrader, ownOrdersOfJudged } from './day-facts.ts'
import type { ExecFiles } from './exec-files.ts'
import type { DueReads } from './due-reads.ts'
import { extendWith } from './extend.ts'
import { conditionVerdictOf, heartbeatOf, lifeFactsOf, type BadLevel } from './send-conditions.ts'
import { withLook } from './settle-facts.ts'
import { halvesOf, refusedForParts, sendHalves } from './send-parts.ts'
import { previewOf, type SendPreview } from './send-preview.ts'
import { NO_READS, pendingFactsOf, type PressReads } from './press-reads.ts'
import type { CancelNoticeDoor } from './refused-notice.ts'
import { standInsOf } from './stand-ins.ts'
import type { ExecutorTokenStore } from './token-store.ts'

/**
 * **A plan sent to MetaTrader, and its order taken back** (EXEC-1 items 3–5; spec §2, §4). The journal's side only:
 * it judges S1–S10, writes ONE request file, and keeps the ledger row. It never places, changes or removes an order —
 * the EA does that, from the file, after its own checks (§4.2). Nothing here runs without his press, except the
 * pass's cancels (`pass.ts`), which only ever remove (E-3). The cancel half is `cancel.ts` (EXEC-CANCEL-1).
 */
export interface ExecutorDeps {
  readonly db: Db
  readonly files: ExecFiles
  readonly token: ExecutorTokenStore
  /** The guard's latest judging of an account, as it was handed on (`onJudged`); null when there is none. */
  readonly judgedOf: (accountId: string) => JudgedDay | null
  readonly now: () => Date
  readonly randomBytes: (size: number) => Uint8Array
  /** SIM only: the commission its broker charges, none (D-747); absent in his journal. */
  readonly commissionFallback?: CommissionFallback | null
  /** Which journal this is — the simulator is never offered a price cancel (UX-10C, scope-warden). Absent: his. */
  readonly instance?: JournalInstance
  /** The recorder's calendar — the news windows an order's life may cross (UX-11A2 item 6). Absent: none said. */
  readonly calendar?: CalendarSource
  /** The desktop door, for a refused cancel's window (EXEC-CANCEL-1, D-1090). Absent: none is drawn. */
  readonly notice?: CancelNoticeDoor | undefined
  /** The moments a settlement needs a read at, counted (EXEC-SENT-1) — the one the guard is lent. Absent: the pass's own. */
  readonly due?: DueReads | undefined
}

export type { PreviewHalf, SendPreview } from './send-preview.ts'
export { NO_READS, sentNow, type PressReads } from './press-reads.ts'
/** The cancel half (EXEC-CANCEL-1): its own file, reached through this one — the routes' one door into the executor. */
export { writeCancel } from './cancel.ts'
export { cancelSend } from './cancel-parts.ts'
/** His word on a send MetaTrader answered unclearly (EXEC-SENT-1, D-1105): its own file, through the same door. */
export { settleByOwner } from './settle-owner.ts'
/** «تمدید…», which sends nothing (D-1268), judged on S7's own reading of the day's deals. */
export const extend = (deps: ExecutorDeps, planId: string, until: string) => extendWith(ownOrdersOfJudged, deps, planId, until)

export type Refused =
  | { readonly refused: 'not-found' } | { readonly refused: 'not-live' } | { readonly refused: 'bad-input'; readonly detail: string }
  | { readonly refused: 'gates'; readonly verdict: SendVerdict; readonly conditions: ConditionVerdict }

/** A send in place of a live order (item 11, `replace.ts`): the order set aside for S7, the time fixed at the press, the
 * side his level was judged on, the order the new row replaces (D-1036). None of it for an ordinary send. */
export interface SendOptions {
  readonly setAside?: string
  readonly time?: CancelTimeChoice
  readonly expectWhen?: CancelWhen | null
  readonly replaces?: string
  readonly reserveSeconds?: number
  /** The send dialog's two «روی چارت» (CHART-1, D-1135) — absent: nothing written; present: written with the order. */
  readonly chartLines?: ChartLevelLines
}

interface Context {
  readonly plan: Card
  readonly account: Account
  readonly judged: JudgedDay | null
  readonly instant: Date
  readonly options: SendOptions
}

function contextOf(deps: ExecutorDeps, planId: string, options: SendOptions = {}): Context | null {
  const plan = getCard(deps.db, planId)
  if (plan === null || plan.deleted_at !== null) return null
  const account = getAccount(deps.db, plan.account_id)
  if (account === null) return null
  const instant = deps.now()
  return { plan, account, judged: freshJudged(deps, account.id, instant), instant, options }
}

/** His conditions, judged at the context's instant (UX-10C) — the dialog's read and his send ask the same question. */
function conditionsOf(deps: ExecutorDeps, context: Context, input: SendConditions, bid: PresentQuote | null): ConditionVerdict | BadLevel {
  const { plan, account, judged, instant } = context
  const brokerNow = judged === null ? null : brokerNowUnix(instant, judged.facts.brokerOffsetMinutes)
  return conditionVerdictOf(deps.files, {
    plan, login: account.mt5_account_number, scale: scaleOf(deps, context), instant, instance: deps.instance ?? 'WORK',
    brokerNowUnix: brokerNow, life: lifeFactsOf(deps.db, deps.calendar, account, plan, judged, brokerNow),
    time: context.options.time, expectWhen: context.options.expectWhen, reserveSeconds: context.options.reserveSeconds,
  }, input, bid)
}

function factsOf(deps: ExecutorDeps, { plan, account, judged, instant, options }: Context, reads: Pick<PressReads, 'pendings' | 'sent_before'>): SendFacts {
  const kept = (order: ExecutorOrder): boolean => order.id !== options.setAside
  const own = listOrdersOfPlan(deps.db, plan.id).filter(kept)
  // Every order not yet ended, at any age (S2's reasoning, for the either/or sibling too — reviewer's minor 2) — and every
  // refused one that may be in MetaTrader: a doubt, or one settled not placed and not yet freed by a read (EXEC-SENT-1, M2).
  const doubtful = listSettleRows(deps.db, account.id, DEFINITE_REFUSALS).filter((order) => mayBeInMetaTrader(order, judged))
  const live = [...listUnendedOrders(deps.db, account.id), ...doubtful].filter(kept)
    .map((order) => ({ plan_card_id: order.plan_card_id, scenario_group_id: order.plan_card_id === null ? null : (getCard(deps.db, order.plan_card_id)?.scenario_group_id ?? null) }))
  const day = dayFactsOf(deps, account, judged, instant)
  return {
    ...day,
    // A replace's second send (`replaces`, set only by `afterCancel`; the route's strict body cannot carry it) is the second
    // half of ONE press whose first half was judged paused or not: a pause pressed in its wait must not strand his order
    // (PAUSE-1, D-1121; data-integrity-reviewer's MAJOR 2 on the plan).
    paused: options.replaces === undefined ? day.paused : null,
    plan: {
      id: plan.id, day: plan.day, open: listOpenPlans(deps.db, account.id).some((open) => open.id === plan.id),
      symbol: plan.symbol, direction: plan.direction, entry_price_scaled: plan.entry_price_scaled, stop_price_scaled: plan.stop_price_scaled,
      target_price_scaled: plan.target_price_scaled, volume_lots_hundredths: plan.volume_lots_hundredths, scenario_group_id: plan.scenario_group_id,
      target2_price_scaled: plan.target2_price_scaled, part1_lots_hundredths: plan.part1_lots_hundredths,
      setup_rr_min_hundredths: plan.setup_id === null ? null : (getSetupInUse(deps.db, plan.setup_id)?.rr_min_hundredths ?? null),
      // Every order it ever had, no window (UX-9, D-1013); one the day's deals name is filled, whatever its row says (M-B);
      // an end MetaTrader held, trusted only on a deals read made after it (DEALS-1).
      own_orders: withLook(deps, ownOrdersOfJudged(own, judged), own, deps.judgedOf(account.id), instant),
      stand_ins: standInsOf(ownOrdersOfJudged, deps.db, plan, judged), // on this same judging (D-1273)
      awaiting_trigger: awaitsTrigger(plan), // UX-8 A2: a prep-born plan before «تریگر زد» — S1 locks the send
    },
    live,
    heartbeat: heartbeatOf(deps.files, account.mt5_account_number, instant),
    login: account.mt5_account_number,
    switchOn: getGuardSettings(deps.db, account.id).executor_enabled === 1,
    tokenSet: deps.token.read() !== null,
    pendings: pendingFactsOf(deps.db, plan, account, instant, reads),
  }
}

/** The plan's symbol's price scale, from the account's own definition (C4) — what every price on its cards is scaled by. */
function scaleOf(deps: ExecutorDeps, { plan, account }: Context): number | undefined {
  return plan.symbol === null ? undefined : getInstrument(deps.db, account.id, plan.symbol)?.price_scale
}

/** The dialog's read: every gate and every condition, and what would be sent. Writes nothing. */
export function preflight(
  deps: ExecutorDeps, planId: string, input: SendConditions = {}, reads: PressReads = NO_READS, options: SendOptions = {},
): { verdict: SendVerdict; conditions: ConditionVerdict; preview: SendPreview } | BadLevel | null {
  const context = contextOf(deps, planId, options)
  if (context === null) return null
  const facts = factsOf(deps, context, reads)
  const verdict = sendGates(facts)
  const conditions = conditionsOf(deps, context, input, reads.bid)
  if ('bad' in conditions) return conditions
  const dayStart = context.judged?.evaluation.figures?.balance_at_day_start_minor ?? null
  const preview = previewOf(context, scaleOf(deps, context), dayStart, verdict, conditions, riskOfHalves(facts, verdict.risk_minor))
  return { verdict, conditions, preview }
}

/**
 * **His press, confirmed**: the gates judged again at this instant — a ✖ writes nothing — then the ledger row, committed,
 * and only then the request file (data-integrity-reviewer, M3). A file can therefore never exist without its row: a
 * write that throws ends the row UNSENT, and a process that dies between the two leaves a SENT row with no file, which
 * holds nothing in MetaTrader: it no longer counts for R9 or the account's delete once its window (`isLiveAt`) is past,
 * but it keeps its plan from being sent again (UX-9, D-1013 — failing closed: the way out is a new plan, never a row
 * marked UNSENT because its file is absent). The reverse — a file the ledger never heard of — is the one silent failure
 * a send must not have. The gates' read and the insert below are one synchronous step: nothing is awaited between them.
 *
 * **His conditions are judged again here, and a ✖ refuses — a condition is never dropped to let it through** (UX-10C,
 * M4): the time, and a price's EA version, mode, heartbeat and Bid age. **The row and the file come from one request
 * object, the row first**: what the ledger says was asked is, byte for byte, what the EA reads.
 *
 * **A two-target plan goes as two orders from this one judging** (PLAN-PARTS-2, D-1238; `send-parts.ts`) — never as one order
 * of its whole volume at the first target: its halves not known whole, it is refused as a gate would refuse it.
 */
export function send(deps: ExecutorDeps, planId: string, input: SendConditions, reads: PressReads, options: SendOptions = {}): ExecutorOrder | Refused {
  const context = contextOf(deps, planId, options)
  if (context === null) return { refused: 'not-found' }
  const parted = options.replaces === undefined ? null : refusedForParts(context.plan)
  if (parted !== null) return parted
  const facts = factsOf(deps, context, reads)
  const verdict = sendGates(facts)
  const conditions = conditionsOf(deps, context, input, reads.bid)
  if ('bad' in conditions) return { refused: 'bad-input', detail: conditions.bad }
  const { plan, account, judged, instant } = context
  const token = deps.token.read()
  const login = account.mt5_account_number
  const scale = scaleOf(deps, context)
  const offset = judged?.facts.brokerOffsetMinutes ?? null
  const brokerNow = offset === null ? null : brokerNowUnix(instant, offset)
  const expiry = conditions.expiry_unix
  const halves = scale === undefined ? null : halvesOf(plan, scale, riskOfHalves(facts, verdict.risk_minor))
  if (!verdict.sendable || !conditions.sendable || (input.cancel_price !== undefined && conditions.cancel === null)
    || verdict.risk_minor === null || token === null || login === null || scale === undefined || offset === null || brokerNow === null || expiry === null
    || plan.symbol === null || plan.direction === null || plan.entry_price_scaled === null || plan.stop_price_scaled === null
    || plan.target_price_scaled === null || plan.volume_lots_hundredths === null
    || (hasTwoParts(plan) && halves === null)) {
    return { refused: 'gates', verdict, conditions }
  }
  const risk = verdict.risk_minor
  const { symbol, direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target, volume_lots_hundredths: lots } = plan
  const request: PlaceRequest = {
    op: 'PLACE', id: freshId(deps, login), plan: plan.id, login, symbol, side: direction === 'LONG' ? 'BUY' : 'SELL',
    entry: priceTextOf(entry, scale), sl: priceTextOf(stop, scale), tp: priceTextOf(target, scale), lots: lotsTextOf(lots),
    expires_broker: brokerStampIso(expiry),
    cancel: conditions.cancel === null ? null : { price: priceTextOf(conditions.cancel.level_scaled, scale), when: conditions.cancel.when },
    created_broker: brokerStampIso(brokerNow), token,
  }
  const utc = instant.toISOString()
  const row: ExecutorOrder = {
    id: request.id, account_id: account.id, plan_card_id: plan.id, login, status: 'SENT', refusal: null, retcode: null, risk_minor: risk,
    expires_broker: request.expires_broker, order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null, cancel_refusal: null,
    cancel_at: null, cancel_price: request.cancel?.price ?? null, cancel_when: request.cancel?.when ?? null, expiry_kind: conditions.expiry_kind,
    // Its own end, from the same instant as `expires_broker` and the offset the send was judged with (0078, D-1033).
    ended_broker: null, ended_cause: null, expires_at: utcOfBrokerUnix(expiry, offset), replaces: options.replaces ?? null, cancel_retcode: null, cancel_try: null, part: null, part_of: null, doubt: null, settled_by: null, settled_at: null, last_ack_n: 0, created_at: utc, updated_at: utc,
  }
  // In the rows' own transaction, only when he sent them: the plan's two level lines (D-1135).
  const levelLines = (): void => { if (options.chartLines !== undefined) setPlanLevelLines(deps.db, plan, options.chartLines, utc) }
  if (halves !== null) return sendHalves(deps, { request, row }, halves, levelLines)
  const order = deps.db.transaction(() => {
    const written = insertExecutorOrder(deps.db, row)
    levelLines()
    return written
  })()
  try {
    deps.files.writeRequest(requestFileOf(login, order.id), formatRequest(request))
  } catch (cause: unknown) {
    markUnsent(deps.db, order.id, deps.now().toISOString())
    throw cause
  }
  return order
}
