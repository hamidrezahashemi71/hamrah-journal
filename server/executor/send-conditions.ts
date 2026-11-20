import { brokerDayOfUnix } from '../../shared/broker-day.ts'
import { cancelConditions, type CancelTimeChoice, type ConditionVerdict, type PriceFacts } from '../../shared/executor/cancel-conditions.ts'
import { expiryFileOf, parseExpiryModes, type ExpiryKind } from '../../shared/executor/expiry-report.ts'
import { heartbeatFileOf, type CancelWhen } from '../../shared/executor/protocol.ts'
import { parseHeartbeat } from '../../shared/executor/protocol-read.ts'
import type { LifeFacts } from '../../shared/executor/life-warnings.ts'
import { HEARTBEAT_FRESH_MS, type SendFacts } from '../../shared/executor/send-gates.ts'
import { currenciesOf } from '../../shared/news/calendar.ts'
import { newsWindowsOf } from '../../shared/prep/news-windows.ts'
import { decimalProblem, parsePriceToScaled } from '../../shared/price.ts'
import type { PresentQuote } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { timeChoiceOf, type SendConditions } from '../../shared/schemas/exec-send.ts'
import type { JournalInstance } from '../../shared/sim/instance.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { newsDayOf } from '../live/news-day.ts'
import type { ExecFiles } from './exec-files.ts'

/**
 * **His conditions at the send, read for the rules** (UX-10C, D-1016) — the EA's two files and the Bid, gathered here
 * and judged by `shared/executor/cancel-conditions.ts`. Nothing is written: the dialog's read and his send both come
 * through here, so a send judges exactly what the dialog showed, again, at its own instant (M4).
 */

/** The EA's heartbeat for this login and its age — what S8 and the price row both read; null with no readable file. */
export function heartbeatOf(files: ExecFiles, login: number | null, instant: Date): SendFacts['heartbeat'] {
  if (login === null) return null
  const name = heartbeatFileOf(login)
  const text = files.read(name)
  const modified = files.modifiedMs(name)
  const beat = text === null ? null : parseHeartbeat(text)
  return beat === null || modified === null ? null : { beat, age_ms: Math.max(0, instant.getTime() - modified) }
}

/**
 * **How the time is kept for this symbol, as EA 1.02 last said** (his Q2) — null when it has not said: no file (an EA
 * before 1.02, or none running), a report older than the heartbeat's 30 s, another login's, or a symbol it did not list.
 */
export function expiryKindNow(files: ExecFiles, login: number | null, symbol: string | null, instant: Date): ExpiryKind | null {
  if (login === null || symbol === null) return null
  const name = expiryFileOf(login)
  const text = files.read(name)
  const modified = files.modifiedMs(name)
  if (text === null || modified === null || instant.getTime() - modified > HEARTBEAT_FRESH_MS) return null
  const report = parseExpiryModes(text)
  return report === null || report.login !== login ? null : (report.modes.get(symbol) ?? null)
}

export interface ConditionContext {
  readonly plan: Card
  readonly login: number | null
  /** The plan's symbol's price scale, from the account's own definition; undefined when it defines none. */
  readonly scale: number | undefined
  readonly instant: Date
  readonly brokerNowUnix: number | null
  readonly instance: JournalInstance
  /** What the order's life may run into — the ⚠ rows' facts (UX-11A2 item 6, `lifeFactsOf`). */
  readonly life: LifeFacts
  /** A change of conditions' second half (item 11): the time fixed at his press, and the side his level was judged on. */
  readonly time?: CancelTimeChoice | undefined
  readonly expectWhen?: CancelWhen | null | undefined
  /** A change of conditions' press keeps a margin for its wait (item 11, data-integrity-reviewer's M1). */
  readonly reserveSeconds?: number | undefined
}

/** A level he typed that the plan's symbol cannot hold (too many decimals, too large) — the request is refused, 400. */
export interface BadLevel {
  readonly bad: string
}

/**
 * **Every condition of this send, judged now.** The Bid is the route's own read of MetaTrader's quote, judged present
 * (`judgedQuote`) — its age counted on to this instant, so a send seconds after the read judges an older Bid. A level
 * asked of a plan with no side, entry or price definition is `unjudged`: not sendable, and S1 or S3 says why.
 */
export function conditionVerdictOf(files: ExecFiles, context: ConditionContext, input: SendConditions, bid: PresentQuote | null): ConditionVerdict | BadLevel {
  const { plan, login, scale, instant } = context
  let price: PriceFacts | 'unjudged' | null = null
  if (input.cancel_price !== undefined) {
    if (plan.direction === null || plan.entry_price_scaled === null || scale === undefined) price = 'unjudged'
    else {
      if (decimalProblem(input.cancel_price, scale) !== null) return { bad: `not a price of ${plan.symbol ?? 'this symbol'} at its digits: ${input.cancel_price}` }
      const read = bid === null ? null : Math.floor((instant.getTime() - Date.parse(bid.read_at)) / 1000)
      price = {
        level_scaled: parsePriceToScaled(input.cancel_price, scale),
        side: plan.direction === 'LONG' ? 'BUY' : 'SELL',
        entry_scaled: plan.entry_price_scaled,
        instance: context.instance,
        heartbeat: heartbeatOf(files, login, instant),
        quote: bid === null || read === null ? null : { bid_scaled: bid.bid_scaled, ask_scaled: bid.ask_scaled, age_seconds: bid.age_seconds + Math.max(0, read) },
        expect_when: context.expectWhen ?? null,
      }
    }
  }
  return cancelConditions({
    brokerNowUnix: context.brokerNowUnix,
    time: context.time ?? timeChoiceOf(input),
    price,
    expiry_kind: expiryKindNow(files, login, plan.symbol, instant),
    life: context.life,
    reserve_seconds: context.reserveSeconds ?? 0,
  })
}

/**
 * **What an order sent now could run into** (UX-11A2 item 6, D-1034): the high-impact news windows of today's broker day
 * on the plan's symbol's currencies — the 09:30 prep's own windows (`newsWindowsOf`), the releases he set aside left out —
 * and his allowed hours (R7), from the guard's latest judging. No calendar wired, no clock, or no judging: none of either,
 * and no row says so (scope-warden's cut). The order cannot outlive today's broker day, so today's windows are all of them.
 */
export function lifeFactsOf(db: Db, calendar: CalendarSource | undefined, account: Account, plan: Card, judged: JudgedDay | null, brokerNowUnix: number | null): LifeFacts {
  if (judged === null || brokerNowUnix === null) return { news: null, hours: null }
  const currencies = new Set(plan.symbol === null ? [] : currenciesOf(plan.symbol))
  const day = newsDayOf(db, calendar, account, brokerDayOfUnix(brokerNowUnix))
  const own = day.state === 'known' ? { ...day, events: day.events.filter((event) => currencies.has(event.currency)) } : day
  const { allowed_from_minute: from, allowed_to_minute: to } = judged.facts.settings
  return {
    news: newsWindowsOf(own),
    hours: from === null || to === null ? null : { from_minute: from, to_minute: to, brokerOffsetMinutes: judged.facts.brokerOffsetMinutes, localOffsetMinutes: judged.facts.localOffsetMinutes },
  }
}
