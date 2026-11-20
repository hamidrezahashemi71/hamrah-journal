import { brokerStampIso } from '../../../shared/broker-clock.ts'
import type { GateReason, PlanField } from '../../../shared/executor/send-gates.ts'
import type { ExecutorOrder } from '../../../shared/schemas/executor-order.ts'
import { formatScaled } from '../../../shared/price.ts'
import { localDateTime } from '../../../shared/time.ts'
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

export function gateText(reason: GateReason, words: Words, money: (minor: number) => string, moodName: (mood: string) => string): string {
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
    case 'risk-ok': return gates.riskOk(money(reason.risk_minor), money(reason.cap_minor))
    case 'risk-above': return gates.riskAbove(money(reason.risk_minor), money(reason.cap_minor))
    case 'risk-unset': return gates.riskUnset(money(reason.risk_minor))
    case 'unpriced': return gates.unpriced
    case 'exit-cost-unknown': return gates.exitCostUnknown
    case 'budget-ok': return gates.budgetOk(money(reason.room_minor), money(reason.risk_minor))
    case 'budget-low': return gates.budgetLow(money(reason.room_minor), money(reason.risk_minor))
    case 'budget-unset': return gates.budgetUnset
    case 'budget-unknown': return gates.budgetUnknown
    case 'daily-limit-reached': return gates.dailyLimit
    case 'prop-ok': return gates.propOk
    case 'prop-unset': return gates.propUnset
    case 'prop-low': return gates.propLow(gates.prop[reason.which], money(reason.room_minor), money(reason.risk_minor))
    case 'prop-unknown': return gates.propUnknown(gates.prop[reason.which])
    case 'day-ok': return gates.dayOk
    case 'day-ended': return gates.dayEnded
    case 'mood-gate': return gates.moodGate(moodName(reason.mood))
    case 'max-trades': return gates.maxTrades(reason.n, reason.max)
    case 'revenge': return gates.revenge(brokerClockOfUnix(reason.until_broker_unix))
    case 'hours': return gates.hours
    case 'near-rollover': return gates.nearRollover
    case 'no-live': return gates.noLive
    case 'resend': return gates.resend(gates.ended[reason.last])
    case 'plan-waiting': return gates.planWaiting
    case 'plan-live': return gates.planLive(brokerClock(reason.expires_broker))
    case 'plan-cancelling': return gates.planCancelling
    case 'plan-unknown': return gates.planUnknown
    case 'plan-filled': return gates.planFilled
    case 'sibling-live': return gates.siblingLive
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
  }
}

/**
 * The retcodes the terminal itself answers with (WRAP-3-LIVE item 1, D-761) — said as what they are, never as «بروکر
 * نپذیرفت»: 10027 is the «Algo Trading» button, seen live on 2026-10-27. Every other retcode is the broker's.
 */
export const TERMINAL_RETCODES = [10_017, 10_018, 10_019, 10_025, 10_027] as const
type TerminalRetcode = (typeof TERMINAL_RETCODES)[number]
const isTerminal = (code: number): code is TerminalRetcode => (TERMINAL_RETCODES as readonly number[]).includes(code)

function refusalText(order: ExecutorOrder, words: Words): string {
  if (order.refusal === null) return ''
  if (order.refusal !== 'SEND_FAILED' || order.retcode === null) return words.refusals[order.refusal]
  const said = isTerminal(order.retcode) ? words.terminalRefusals[order.retcode] : words.refusals.SEND_FAILED
  return `${said}${words.retcode(order.retcode)}`
}

/**
 * The plan's line for its newest request: its status, and the cancel written for it when there was one. UX-10C: a
 * live order says its price cancel («… · لغو اگر Bid ≥ X»); an end says its cause and its moment on the broker's clock,
 * as the EA reported it — a removal for his price before any cancel, since it is what the EA did.
 */
export function statusText(order: ExecutorOrder, words: Words, replaced = false): string {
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
      case 'REFUSED': return `${words.status.REFUSED(refused)}${at}`
      case 'REMOVED': return `${words.status.REMOVED}${at}`
      case 'EXPIRED': return `${words.status.EXPIRED}${at}`
      case 'FILLED': return `${words.status.FILLED}${at}`
    }
  })()
  if (order.cancel_reason === null) return status
  // A cancel a change of his conditions made (UX-11A2 item 11): OWNER on the wire, «تغییر شرط‌ها» here — a later order
  // names it (`replaces`, 0078), never a guess from timing.
  const why = replaced ? words.replacedReason : words.reasons[order.cancel_reason]
  // The cancel's own moment where the ledger kept it (0073, UX-9); before 0073 it was never kept.
  const cancel = order.cancel_refusal !== null ? words.cancelRefused(words.refusals[order.cancel_refusal])
    : order.cancel_at !== null ? words.cancelledAt(localClock(order.cancel_at), why) : words.cancelled(why)
  return order.status === 'REMOVED' ? cancel : `${status} · ${cancel}`
}

/**
 * **An earlier send of the plan, listed under its status line** (UX-9 item 1, his Q3): «ارسال 10:42 · منقضی شد»,
 * «ارسال 11:05 · لغو 11:20: به دستور شما». The ledger is the record — one row per send (D-708).
 */
export function sendLine(order: ExecutorOrder, words: Words, replaced = false): string {
  return `${words.sentAt(localClock(order.created_at))} · ${statusText(order, words, replaced)}`
}