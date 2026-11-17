import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { expiryOf } from '../../shared/executor/day-gates.ts'
import {
  execIdOf, formatRequest, heartbeatFileOf, lotsTextOf, priceTextOf, requestFileOf, type CancelReason, type ExecRequest,
} from '../../shared/executor/protocol.ts'
import { ownOrdersOf } from '../../shared/executor/plan-orders.ts'
import { parseHeartbeat } from '../../shared/executor/protocol-read.ts'
import { sendGates, type CommissionFallback, type SendFacts, type SendVerdict } from '../../shared/executor/send-gates.ts'
import { plannedRrHundredths, riskPctBpOf } from '../../shared/risk.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { isLiveAt, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import { getInstrument } from '../repository/instruments.ts'
import { execIdTaken, insertExecutorOrder, listOrdersOfPlan, listUnendedOrders, markCancelled, markUnsent } from '../repository/executor-orders.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { awaitsTrigger } from '../../shared/plan-trigger.ts'
import { getSetupInUse } from '../repository/setups.ts'
import { dayFactsOf, freshJudged } from './day-facts.ts'
import type { ExecFiles } from './exec-files.ts'
import type { ExecutorTokenStore } from './token-store.ts'

/**
 * **A plan sent to MetaTrader, and its order taken back** (EXEC-1 items 3–5; spec §2, §4). The journal's side only:
 * it judges S1–S9, writes ONE request file, and keeps the ledger row. It never places, changes or removes an order —
 * the EA does that, from the file, after its own checks (§4.2). Nothing here runs without his press, except the
 * pass's cancels (`pass.ts`), which only ever remove (E-3).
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
}

/** What the dialog shows above the gate rows: the numbers that will be sent, as text at the instrument's own digits. */
export interface SendPreview {
  readonly login: number | null
  readonly symbol: string | null
  readonly side: 'BUY' | 'SELL' | null
  readonly entry: string | null
  readonly sl: string | null
  readonly tp: string | null
  readonly lots: string | null
  readonly risk_minor: number | null
  readonly risk_pct_bp: number | null
  readonly rr_hundredths: number | null
  readonly expires_broker: string | null
}

export type Refused = { readonly refused: 'not-found' } | { readonly refused: 'gates'; readonly verdict: SendVerdict } | { readonly refused: 'not-live' }

interface Context {
  readonly plan: Card
  readonly account: Account
  readonly judged: JudgedDay | null
  readonly instant: Date
}

function contextOf(deps: ExecutorDeps, planId: string): Context | null {
  const plan = getCard(deps.db, planId)
  if (plan === null || plan.deleted_at !== null) return null
  const account = getAccount(deps.db, plan.account_id)
  if (account === null) return null
  const instant = deps.now()
  return { plan, account, judged: freshJudged(deps, account.id, instant), instant }
}

function heartbeatOf(deps: ExecutorDeps, login: number | null, instant: Date): SendFacts['heartbeat'] {
  if (login === null) return null
  const name = heartbeatFileOf(login)
  const text = deps.files.read(name)
  const modified = deps.files.modifiedMs(name)
  const beat = text === null ? null : parseHeartbeat(text)
  return beat === null || modified === null ? null : { beat, age_ms: Math.max(0, instant.getTime() - modified) }
}

function factsOf(deps: ExecutorDeps, { plan, account, judged, instant }: Context): SendFacts {
  // Every order not yet ended, at any age (S2's reasoning, for the either/or sibling too — reviewer's minor 2).
  const live = listUnendedOrders(deps.db, account.id)
    .map((order) => ({ plan_card_id: order.plan_card_id, scenario_group_id: order.plan_card_id === null ? null : (getCard(deps.db, order.plan_card_id)?.scenario_group_id ?? null) }))
  // An order the day's deals name is filled, whatever its row says (reviewer M-B: a part fill while the EA was off).
  const dealtOrders = new Set((judged?.deals ?? []).map((deal) => `ORDER:${String(deal.order)}`))
  return {
    ...dayFactsOf(deps, account, judged, instant),
    plan: {
      id: plan.id, day: plan.day, open: listOpenPlans(deps.db, account.id).some((open) => open.id === plan.id),
      symbol: plan.symbol, direction: plan.direction, entry_price_scaled: plan.entry_price_scaled, stop_price_scaled: plan.stop_price_scaled,
      target_price_scaled: plan.target_price_scaled, volume_lots_hundredths: plan.volume_lots_hundredths, scenario_group_id: plan.scenario_group_id,
      setup_rr_min_hundredths: plan.setup_id === null ? null : (getSetupInUse(deps.db, plan.setup_id)?.rr_min_hundredths ?? null),
      own_orders: ownOrdersOf(listOrdersOfPlan(deps.db, plan.id), dealtOrders), // every order it ever had, no window (UX-9, D-1013)
      awaiting_trigger: awaitsTrigger(plan), // UX-8 A2: a prep-born plan before «تریگر زد» — S1 locks the send
    },
    live,
    heartbeat: heartbeatOf(deps, account.mt5_account_number, instant),
    login: account.mt5_account_number,
    switchOn: getGuardSettings(deps.db, account.id).executor_enabled === 1,
    tokenSet: deps.token.read() !== null,
  }
}

/** The plan's symbol's price scale, from the account's own definition (C4) — what every price on its cards is scaled by. */
function scaleOf(deps: ExecutorDeps, { plan, account }: Context): number | undefined {
  return plan.symbol === null ? undefined : getInstrument(deps.db, account.id, plan.symbol)?.price_scale
}

function previewOf(deps: ExecutorDeps, context: Context, verdict: SendVerdict): SendPreview {
  const { plan, account, judged, instant } = context
  const scale = scaleOf(deps, context)
  const price = (scaled: number | null): string | null => (scaled === null || scale === undefined ? null : priceTextOf(scaled, scale))
  const expiry = judged === null ? null : expiryOf(brokerNowUnix(instant, judged.facts.brokerOffsetMinutes))
  const sod = judged?.evaluation.figures?.balance_at_day_start_minor ?? null
  return {
    login: account.mt5_account_number,
    symbol: plan.symbol,
    side: plan.direction === null ? null : plan.direction === 'LONG' ? 'BUY' : 'SELL',
    entry: price(plan.entry_price_scaled), sl: price(plan.stop_price_scaled), tp: price(plan.target_price_scaled),
    lots: plan.volume_lots_hundredths === null ? null : lotsTextOf(plan.volume_lots_hundredths),
    risk_minor: verdict.risk_minor,
    risk_pct_bp: verdict.risk_minor === null || sod === null || sod <= 0 ? null : riskPctBpOf(verdict.risk_minor, sod),
    rr_hundredths: plan.entry_price_scaled === null || plan.stop_price_scaled === null || plan.target_price_scaled === null
      ? null : plannedRrHundredths(plan.entry_price_scaled, plan.stop_price_scaled, plan.target_price_scaled),
    expires_broker: expiry === null ? null : brokerStampIso(expiry),
  }
}

/** The dialog's read: every gate, and what would be sent. Writes nothing. */
export function preflight(deps: ExecutorDeps, planId: string): { verdict: SendVerdict; preview: SendPreview } | null {
  const context = contextOf(deps, planId)
  if (context === null) return null
  const verdict = sendGates(factsOf(deps, context))
  return { verdict, preview: previewOf(deps, context, verdict) }
}

/** A new id, taken nowhere — not in the ledger, not as a file already in the folder (spec §3: never reused). */
function freshId(deps: ExecutorDeps, login: number): string {
  for (;;) {
    const id = execIdOf(deps.randomBytes(8))
    if (!execIdTaken(deps.db, id) && !deps.files.has(requestFileOf(login, id))) return id
  }
}

/**
 * **His press, confirmed**: the gates judged again at this instant — a ✖ writes nothing — then the ledger row, committed,
 * and only then the request file (data-integrity-reviewer, M3). A file can therefore never exist without its row: a
 * write that throws ends the row UNSENT, and a process that dies between the two leaves a SENT row with no file, which
 * holds nothing in MetaTrader: it no longer counts for R9 or the account's delete once its window (`isLiveAt`) is past,
 * but it keeps its plan from being sent again (UX-9, D-1013 — failing closed: the way out is a new plan, never a row
 * marked UNSENT because its file is absent). The reverse — a file the ledger never heard of — is the one silent failure
 * a send must not have. The gates' read and the insert below are one synchronous step: nothing is awaited between them.
 */
export function send(deps: ExecutorDeps, planId: string): ExecutorOrder | Refused {
  const context = contextOf(deps, planId)
  if (context === null) return { refused: 'not-found' }
  const verdict = sendGates(factsOf(deps, context))
  const { plan, account, judged, instant } = context
  const token = deps.token.read()
  const login = account.mt5_account_number
  const scale = scaleOf(deps, context)
  const brokerNow = judged === null ? null : brokerNowUnix(instant, judged.facts.brokerOffsetMinutes)
  const expiry = brokerNow === null ? null : expiryOf(brokerNow)
  if (!verdict.sendable || verdict.risk_minor === null || token === null || login === null || scale === undefined || brokerNow === null || expiry === null
    || plan.symbol === null || plan.direction === null || plan.entry_price_scaled === null || plan.stop_price_scaled === null
    || plan.target_price_scaled === null || plan.volume_lots_hundredths === null) {
    return { refused: 'gates', verdict }
  }
  const risk = verdict.risk_minor
  const { symbol, direction, entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target, volume_lots_hundredths: lots } = plan
  const utc = instant.toISOString()
  const order = deps.db.transaction(() => insertExecutorOrder(deps.db, {
    id: freshId(deps, login), account_id: account.id, plan_card_id: plan.id, login, status: 'SENT', refusal: null, retcode: null, risk_minor: risk,
    expires_broker: brokerStampIso(expiry), order_ticket: null, position_ticket: null, cancel_id: null, cancel_reason: null,
    cancel_refusal: null, cancel_at: null, last_ack_n: 0, created_at: utc, updated_at: utc,
  }))()
  const request: ExecRequest = {
    op: 'PLACE', id: order.id, plan: plan.id, login, symbol, side: direction === 'LONG' ? 'BUY' : 'SELL',
    entry: priceTextOf(entry, scale), sl: priceTextOf(stop, scale), tp: priceTextOf(target, scale), lots: lotsTextOf(lots),
    expires_broker: brokerStampIso(expiry), created_broker: brokerStampIso(brokerNow), token,
  }
  try {
    deps.files.writeRequest(requestFileOf(login, order.id), formatRequest(request))
  } catch (cause: unknown) {
    markUnsent(deps.db, order.id, deps.now().toISOString())
    throw cause
  }
  return order
}

/**
 * **A cancel, written, then marked** (scope-warden's condition 7): the file first, and only once it is in place are
 * the rows marked — so a write that fails leaves the orders unmarked and the next tick tries again, never an order
 * still live in MetaTrader that the journal thinks it already asked to remove. One CANCEL names its order; a
 * CANCEL_ALL removes every order of the EA's own magic and `H#` tag. Returns the ids it marked.
 *
 * **Only a PLACED order is cancelled** (data-integrity-reviewer, M2): the EA may take its files in any order, so a cancel
 * written while the order is still SENT could be handled before its PLACE and the order then placed after it — live
 * under a red gate, shown as removed. A SENT order is left for the tick after its PLACED answer, which cancels it then.
 */
export function writeCancel(deps: ExecutorDeps, login: number, orders: readonly ExecutorOrder[], reason: CancelReason, target: 'one' | 'all'): string[] {
  const instant = deps.now()
  const pending = orders.filter((order) => order.status === 'PLACED' && order.cancel_id === null && isLiveAt(order, instant.getTime()))
  if (pending.length === 0) return []
  const token = deps.token.read()
  if (token === null) throw new Error('[executor] no token is set: the cancel was not written')
  // The account's measured clock, not the guard's last judging: «لغو سفارش» must work while the guard is not reading.
  const offset = clockBasis(listOffsetsFor(deps.db, pending[0]?.account_id ?? '', login), null)?.storedFrom?.offset_minutes
  if (offset === undefined) throw new Error('[executor] the broker’s clock is not known: the cancel was not written')
  const created = brokerStampIso(brokerNowUnix(instant, offset))
  const id = freshId(deps, login)
  const first = pending[0]
  const request: ExecRequest = target === 'one' && first !== undefined
    ? { op: 'CANCEL', id, target: first.id, login, created_broker: created, token, reason }
    : { op: 'CANCEL_ALL', id, login, created_broker: created, token, reason }
  deps.files.writeRequest(requestFileOf(login, id), formatRequest(request))
  return markCancelled(deps.db, target === 'one' && first !== undefined ? [first.id] : pending.map((order) => order.id), id, reason, instant.toISOString())
}

/**
 * «لغو سفارش»: his own cancel of a placed order. Refused when it is not placed (a SENT order may not be in MetaTrader
 * yet — M2; the button appears with its PLACED answer), or a cancel was already written.
 */
export function cancelByOwner(deps: ExecutorDeps, order: ExecutorOrder): string[] | Refused {
  if (order.status !== 'PLACED' || order.cancel_id !== null || !isLiveAt(order, deps.now().getTime())) return { refused: 'not-live' }
  return writeCancel(deps, order.login, [order], 'OWNER', 'one')
}
