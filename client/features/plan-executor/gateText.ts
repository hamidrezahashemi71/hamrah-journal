import type { ReactNode } from 'react'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { CANCEL_TRIES, trySaidOf } from '../../../shared/executor/cancel-retry.ts'
import { isNotPlaced, outcomeUnknown, type DoubtLook } from '../../../shared/executor/plan-orders.ts'
import type { PartsRr } from '../../../shared/executor/parts-gate.ts'
import { refusalWordsOf } from '../../../shared/executor/refusal-words.ts'
import type { GateReason, PlanField } from '../../../shared/executor/send-gates.ts'
import { cancelStateOf, type ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { formatScaled } from '../../../shared/price.ts'
import { localDateTime, nowIsoWithOffset } from '../../../shared/time.ts'
import { ruleText } from './conditionText.ts'
import type en from './locale/en.ts'

/**
 * **A gate row's words, and a sent order's status line** (EXEC-1 items 3, 6) — pure: the server judged every gate and
 * the EA answered every status; this only words them. Money arrives as a formatter so the currency is the account's.
 */
type Words = typeof en

const hundredths = (value: number): string => formatScaled(value, 100)
/** A broker wall time's `HH:MM` — what the files carry, said as broker time beside it. */
const brokerClock = (wall: string): string => wall.slice(11, 16)
const brokerClockOfUnix = (unix: number): string => brokerClock(brokerStampIso(unix))
/** A ledger instant (UTC) on his own clock, `HH:MM` — as every card's time is said. */
const localClock = (utc: string): string => localDateTime(utc).slice(11)

/** The moment of the journal's latest read of MetaTrader's deals, to the second, on his own clock — named as the deals read. */
export function readText(look: DoubtLook | null, words: Words): string {
  return look?.read_at == null ? words.settle.noRead : words.settle.lastRead(nowIsoWithOffset(new Date(look.read_at)).slice(11, 19))
}

/** Each half's R:R and their average, as figures — the average is information, never what a half was judged on (D-1237). */
const partsOf = (rr: PartsRr): { first: string; second: string; average: string | null } => (
  { first: hundredths(rr.first_hundredths), second: hundredths(rr.second_hundredths), average: rr.average_hundredths === null ? null : hundredths(rr.average_hundredths) })

export function gateText(reason: GateReason, words: Words, money: (minor: number) => string, moodName: (mood: string) => string): ReactNode {
  const gates = words.gates
  switch (reason.key) {
    case 'complete': return gates.complete
    case 'incomplete': return gates.incomplete(reason.missing.map((field: PlanField) => words.fields[field]).join('، '))
    case 'stop-side': return gates.stopSide
    case 'target-side': return gates.targetSide
    case 'not-today': return gates.notToday(reason.plan_day)
    case 'not-open': return gates.notOpen
    case 'awaiting-trigger': return gates.awaitingTrigger
    case 'rr-ok': return gates.rrOk(hundredths(reason.rr_hundredths), hundredths(reason.min_hundredths), gates.source[reason.source])
    case 'rr-below': return gates.rrBelow(hundredths(reason.rr_hundredths), hundredths(reason.min_hundredths), gates.source[reason.source])
    case 'rr-unset': return gates.rrUnset(reason.rr_hundredths === null ? null : hundredths(reason.rr_hundredths))
    case 'target2-side': return gates.target2Side
    case 'half-empty': return gates.halfEmpty(gates.half[reason.half])
    case 'half-below-min': return gates.halfBelowMin(gates.half[reason.half], hundredths(reason.lots_hundredths), hundredths(reason.min_lot))
    case 'half-off-step': return gates.halfOffStep(gates.half[reason.half], hundredths(reason.lots_hundredths), hundredths(reason.lot_step))
    case 'rr-parts-ok': return gates.rrPartsOk(partsOf(reason), hundredths(reason.min_hundredths), gates.source[reason.source])
    case 'rr-parts-below': return gates.rrPartsBelow(partsOf(reason), hundredths(reason.min_hundredths), gates.source[reason.source])
    case 'rr-parts-unset': return gates.rrPartsUnset(partsOf(reason))
    case 'risk-ok': return gates.riskOk(money(reason.risk_minor), money(reason.cap_minor))
    case 'risk-above': return gates.riskAbove(money(reason.risk_minor), money(reason.cap_minor))
    case 'risk-unset': return gates.riskUnset(money(reason.risk_minor))
    case 'risk-above-symbol': return gates.riskAboveSymbol(money(reason.distance_minor), reason.symbol, money(reason.cap_minor))
    case 'risk-ok-symbol': return gates.riskOkSymbol(money(reason.distance_minor), reason.symbol, money(reason.symbol_cap_minor), money(reason.risk_minor), reason.cap_minor === null ? null : money(reason.cap_minor))
    case 'unpriced': return gates.unpriced
    case 'exit-cost-unknown': return gates.exitCostUnknown
    case 'budget-ok': return gates.budgetOk(money(reason.room_minor), money(reason.risk_minor))
    case 'budget-low': return gates.budgetLow(money(reason.room_minor), money(reason.risk_minor))
    case 'budget-unset': return gates.budgetUnset
    case 'budget-unknown': return gates.budgetUnknown
    case 'daily-limit-reached': return gates.dailyLimit
    case 'symbol-low': return gates.symbolLow(reason.symbol, money(reason.room_minor), money(reason.risk_minor))
    case 'pending-low': return gates.pendingLow(reason.n, money(reason.sum_minor), money(reason.risk_minor), money(reason.limit_minor))
    case 'pending-unread': return gates.pendingUnread
    case 'positions-moved': return gates.positionsMoved
    case 'pending-no-stop': return gates.pendingNoStop(ticketNumber(reason.ticket))
    case 'pending-unpriced': return gates.pendingUnpriced(reason.symbol)
    case 'pending-scale': return gates.pendingScale(ticketNumber(reason.ticket), reason.symbol)
    case 'stack-ok': return gates.stackOk(gates.sides[reason.side], reason.symbol)
    case 'leg-before-be': return gates.legBeforeBe(gates.sidesTitle[reason.side], reason.symbol, ticketNumber(reason.ticket))
    case 'order-live': return gates.orderLive(gates.sides[reason.side], reason.symbol, ticketNumber(reason.ticket)) // an unanswered send: its `H#…`, whole
    case 'prop-ok': return gates.propOk
    case 'prop-unset': return gates.propUnset
    case 'prop-low': return gates.propLow(gates.prop[reason.which], money(reason.room_minor), money(reason.risk_minor))
    case 'prop-unknown': return gates.propUnknown(gates.prop[reason.which])
    case 'day-ok': return gates.dayOk
    case 'day-ended': return gates.dayEnded
    case 'paused': return reason.until_broker_unix === null ? gates.pausedOpen : gates.paused(brokerClockOfUnix(reason.until_broker_unix))
    case 'mood-gate': return gates.moodGate(moodName(reason.mood))
    case 'max-trades': return gates.maxTrades(reason.n, reason.max)
    case 'revenge': return gates.revenge(brokerClockOfUnix(reason.until_broker_unix))
    case 'hours': return gates.hours
    case 'near-rollover': return gates.nearRollover
    case 'no-live': return gates.noLive
    case 'resend': return gates.resend(gates.ended[reason.last])
    case 'plan-waiting': return gates.planWaiting(localClock(reason.since))
    case 'plan-live': return gates.planLive(brokerClock(reason.expires_broker))
    case 'plan-cancelling': return gates.planCancelling
    case 'plan-unknown': return gates.planUnknown(refusalWordsOf(reason.refusal, reason.retcode, words), readText(reason.look, words))
    case 'plan-filled': return gates.planFilled
    case 'sibling-live': return gates.siblingLive
    case 'sibling-filled': return gates.siblingFilled
    case 'sibling-unread': return gates.siblingUnread
    case 'sibling-by-hand': return gates.siblingByHand
    case 'ticketed': return gates.ticketed
    case 'by-hand': return gates.byHand
    case 'healthy': return gates.healthy(reason.mode, reason.version)
    case 'guard-stale': return gates.guardStale
    case 'heartbeat-stale': return gates.heartbeatStale
    case 'ea-disabled': return gates.eaDisabled
    case 'algo-off': return gates.algoOff
    case 'wrong-login': return gates.wrongLogin(String(reason.login))
    case 'switch-on': return gates.switchOn
    case 'switch-off': return gates.switchOff
    case 'no-token': return gates.noToken
    case 'no-login': return gates.noLogin
    case 'no-facts': return gates.noFacts
    case 'settle-read': return gates.settleRead
  }
}

function refusalText(order: ExecutorOrder, words: Words): string {
  return order.refusal === null ? '' : refusalWordsOf(order.refusal, order.retcode, words)
}

/**
 * The plan's line for its newest request: its status, and the cancel written for it when there was one. UX-10C: a
 * live order says its price cancel («… · لغو اگر Bid ≥ X»); an end says its cause and its moment on the broker's clock,
 * as the EA reported it — a removal for his price before any cancel, since it is what the EA did. Judged at `nowMs`, a
 * placed order's cancel past `CANCEL_ANSWER_MS` with no answer says so («لغو 12:26 — پاسخی نیامد», EXEC-CANCEL-1); with no
 * moment given, never. A journal cancel says which of its tries it is (EXEC-CANCEL-2, `trySaidOf`): « · تلاش 2 از 4».
 *
 * **What settled it is said with it** (EXEC-SENT-1, D-1106): found in MetaTrader after an unclear answer — by the journal, or by
 * his word — and when (the latest decision's); a refusal that may have been placed says so; one settled not placed says that.
 */
export function statusText(order: ExecutorOrder, words: Words, replaced = false, nowMs: number | null = null): string {
  return `${orderText(order, words, replaced, nowMs)}${foundText(order, words)}`
}

function foundText(order: ExecutorOrder, words: Words): string {
  if (order.doubt === null || order.settled_at === null || isNotPlaced(order)) return ''
  const time = localClock(order.settled_at)
  if (order.settled_by === 'OWNER') return words.settle.foundByYou(time)
  // Ended: the row keeps its latest decision alone, and an order he found may have been followed to its end by the journal.
  return order.status === 'PLACED' ? words.settle.foundByJournal(time) : words.settle.seenByJournal(time)
}

function notPlacedText(order: ExecutorOrder, words: Words): string {
  const time = localClock(order.settled_at ?? order.updated_at)
  return order.settled_by === 'OWNER' ? words.settle.notPlacedByYou(time) : words.settle.notPlacedByJournal(time)
}

function orderText(order: ExecutorOrder, words: Words, replaced: boolean, nowMs: number | null): string {
  const refused = refusalText(order, words)
  const at = order.ended_broker === null ? '' : words.card.endedAt(brokerClock(order.ended_broker))
  const level = order.cancel_price === null || order.cancel_when === null ? '' : words.card.priceCancel(ruleText(order.cancel_when, order.cancel_price, words))
  if (order.status === 'REMOVED' && order.ended_cause === 'PRICE' && order.cancel_price !== null && order.ended_broker !== null) {
    return words.card.removedPrice(order.cancel_price, brokerClock(order.ended_broker))
  }
  const status = (() => {
    switch (order.status) {
      case 'SENT': return `${words.status.SENT}${level}`
      case 'UNSENT': return words.status.UNSENT
      case 'WOULD_PLACE': return words.status.WOULD_PLACE
      case 'PLACED': return `${words.status.PLACED(brokerClock(order.expires_broker))}${level}`
      case 'REFUSED': return isNotPlaced(order) ? notPlacedText(order, words) : `${words.status.REFUSED(refused)}${at}${outcomeUnknown(order) ? words.settle.maybe : ''}`
      case 'REMOVED': return `${words.status.REMOVED}${at}`
      case 'EXPIRED': return `${words.status.EXPIRED}${at}`
      case 'FILLED': return `${words.status.FILLED}${at}`
    }
  })()
  if (order.cancel_reason === null) return status
  // A cancel a change of his conditions made (UX-11A2 item 11): OWNER on the wire, «تغییر شرط‌ها» here — a later order
  // names it (`replaces`, 0078), never a guess from timing.
  const why = replaced ? words.replacedReason : words.reasons[order.cancel_reason]
  // The cancel's own moment where the ledger kept it (0073, UX-9); before 0073 it was never kept. A refusal says
  // MetaTrader's code where the ledger kept it (0083, D-1088): 10031 is no connection to the broker, not the broker.
  const unanswered = nowMs !== null && order.status === 'PLACED' && cancelStateOf(order, nowMs) === 'unanswered'
  const cancel = order.cancel_refusal !== null ? words.cancelRefused(refusalWordsOf(order.cancel_refusal, order.cancel_retcode, words))
    : order.cancel_at === null ? words.cancelled(why)
      : unanswered ? words.cancelUnanswered(localClock(order.cancel_at)) : words.cancelledAt(localClock(order.cancel_at), why)
  const tried = trySaidOf(order)
  const said = tried === null ? cancel : `${cancel}${words.cancelTry(String(tried), String(CANCEL_TRIES))}`
  return order.status === 'REMOVED' ? said : `${status} · ${said}`
}

/** What is said of an order, named by its half when it is one of two (PLAN-PARTS-2, D-1239) — by the ORDER's own `part`. */
export const halfText = (order: Pick<ExecutorOrder, 'part'>, said: string, words: Words): string =>
  (order.part == null ? said : words.halves.line(words.halves.half[order.part], said))

/**
 * **An earlier send of the plan, listed under its status line** (UX-9 item 1, his Q3): «ارسال 10:42 · منقضی شد»,
 * «ارسال 11:05 · لغو 11:20: به دستور شما». The ledger is the record — one row per send (D-708).
 */
export function sendLine(order: ExecutorOrder, words: Words, replaced = false): string {
  return `${words.sentAt(localClock(order.created_at))} · ${halfText(order, statusText(order, words, replaced), words)}`
}