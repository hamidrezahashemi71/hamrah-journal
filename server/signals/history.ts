import { brokerStampIso, brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { kindFilledFrom } from '../../shared/card-kinds/index.ts'
import { actionsOf, windowOf, type ActionPlan, type ActionTrade } from '../../shared/edge-health/actions.ts'
import { unwalkable } from '../../shared/edge-health/outcome-days.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import type { SignalHistoryRow, SignalReal, SignalVerdict } from '../../shared/schemas/signal-history.ts'
import { isOpenTrade } from '../../shared/trade-open.ts'
import { tradeOutcome } from '../../shared/trade-outcome.ts'
import type { Db } from '../db/connection.ts'
import type { WithheldWhy } from '../edge-health/outcome-days-pass.ts'
import { getDayWatch } from '../repository/day-watch.ts'
import { getInstrument } from '../repository/instruments.ts'
import { listSettlingCards } from '../repository/settling-cards.ts'
import { latestBrokerTimeOn, listSignalTrades, planSentFacts } from '../repository/signal-actions.ts'
import { plansOfSignals, signalPlanCardIds } from '../repository/signal-plans.ts'
import { reconciledTradesOf } from '../repository/signal-reconciliations.ts'
import { shadowOutcomesOf } from '../repository/signal-shadow-outcomes.ts'

/**
 * **Each shadow signal's line of history** (SIG-HIST-1, D-1074): what the market did by the declared rule (its outcome
 * row, or why there is none), what he did (`actionsOf`, from the records), and his trade's own figures. Reads only —
 * nothing here writes; the day's list and «آمار» both read it, so they can never disagree.
 */
export interface HistoryContext {
  readonly now: Date
  /** The daily outcomes pass's last word on the account's withheld signals — empty after a restart. */
  readonly withheld: ReadonlyMap<string, WithheldWhy>
  /** The guard watches this account now: today's MetaTrader is being recorded as it trades. */
  readonly watching: boolean
}

export function signalHistoryOf(db: Db, accountId: string, signals: readonly Signal[], context: HistoryContext): SignalHistoryRow[] {
  if (signals.length === 0) return []
  const ids = signals.map((signal) => signal.id)
  const outcomes = shadowOutcomesOf(db, ids)
  const links = plansOfSignals(db, accountId, ids)
  const sent = new Map(planSentFacts(db, accountId, links.map((link) => link.card_id)).map((plan) => [plan.card_id, plan]))
  const plans = new Map<string, ActionPlan>(links.flatMap((link) => { const plan = sent.get(link.card_id); return plan === undefined ? [] : [[link.signal_id, plan] as const] }))
  const reconciled = reconciledTradesOf(db, ids)
  // A trade recorded from the plan of a signal this read does not hold is that signal's, never one of these (the
  // reviewer's MINOR 2: else the day's list and «آمار»'s range could give one trade to two signals).
  const ownPlans = new Set(links.map((link) => link.card_id))
  const signalPlans = signalPlanCardIds(db, accountId)
  const cards = tradesOf(db, accountId, signals, [...ownPlans], [...reconciled.values()])
    .filter((card) => card.from_plan_card_id === null || ownPlans.has(card.from_plan_card_id) || !signalPlans.has(card.from_plan_card_id))
  const did = actionsOf(signals, { plans, reconciled, trades: cards.flatMap(actionTrade), knownThrough: knownThrough(db, accountId, signals, context) })
  const instrumentOf = memo((symbol: string) => getInstrument(db, accountId, symbol))
  const realOf = realFigures(db, accountId, cards, instrumentOf)
  return signals.map((signal) => {
    const action = did.get(signal.id) ?? { action: 'UNKNOWN' as const, plan_card_id: null, trade_card_id: null }
    return {
      signal_id: signal.id, verdict: verdictOf(signal, outcomes, context, instrumentOf(signal.symbol)), ...action,
      real: action.trade_card_id === null ? { state: 'NONE' } : realOf(action.trade_card_id),
    }
  })
}

function verdictOf(signal: Signal, outcomes: ReturnType<typeof shadowOutcomesOf>, context: HistoryContext, instrument: Instrument | null): SignalVerdict {
  const row = outcomes.get(signal.id)
  if (row !== undefined) return { state: 'JUDGED', outcome: row.bt_outcome, day_rule: row.day_rule, net_minor: row.bt_net_minor, r_hundredths: row.bt_r_hundredths }
  if (signal.broker_day >= brokerDayOfUnix(brokerNowUnix(context.now, signal.broker_offset_minutes))) return { state: 'OPEN' }
  const never = unwalkable(signal, instrument)
  if (never !== null) return { state: 'UNWALKABLE', reason: never }
  return context.withheld.get(signal.id) === 'NO_BAR' ? { state: 'NO_BAR' } : { state: 'NOT_JUDGED' }
}

/** His #trades a signal may be: its plan's, a reconciliation's, and those entered across the signals' windows. */
function tradesOf(db: Db, accountId: string, signals: readonly Signal[], planIds: readonly string[], tradeIds: readonly string[]): Card[] {
  const tradeKind = kindFilledFrom('DEAL', 'opening')?.id
  if (tradeKind === undefined) return []
  // A reduce, not a spread: a long range of signals never meets the arguments' limit (the reviewer's note).
  const bounds = signals.map((signal) => windowOf(signal)).reduce(
    (span, window) => ({ from: Math.min(span.from, window.window_from), to: Math.max(span.to, window.window_to) }),
    { from: Number.POSITIVE_INFINITY, to: Number.NEGATIVE_INFINITY },
  )
  const [from, to] = [brokerStampIso(bounds.from), brokerStampIso(bounds.to)]
  return listSignalTrades(db, accountId, tradeKind, { from, to }, planIds, tradeIds)
}

function actionTrade(card: Card): ActionTrade[] {
  if (card.symbol === null || card.direction === null) return []
  return [{ id: card.id, symbol: card.symbol, side: card.direction, entry_time: card.mt5_broker_time === null ? null : brokerUnixOfStamp(card.mt5_broker_time), from_plan_card_id: card.from_plan_card_id }]
}

/**
 * Until when his MetaTrader is known recorded on a broker day — the recording writes only the current day's deals, so
 * only a minute the journal watched that day counts: the day's watch fact (`day_watch`), a broker fact recorded that day,
 * or — today — the guard watching the account now.
 */
function knownThrough(db: Db, accountId: string, signals: readonly Signal[], context: HistoryContext): (day: string) => number | null {
  const offsetOf = new Map(signals.map((signal) => [signal.broker_day, signal.broker_offset_minutes]))
  return memo((day: string) => {
    const offset = offsetOf.get(day)
    const now = offset === undefined ? null : brokerNowUnix(context.now, offset)
    const latest = latestBrokerTimeOn(db, accountId, day)
    const known = [
      getDayWatch(db, accountId, day)?.last_read_time ?? null,
      latest === null ? null : brokerUnixOfStamp(latest),
      context.watching && now !== null && brokerDayOfUnix(now) === day ? now : null,
    ].filter((time): time is number => time !== null)
    return known.length === 0 ? null : Math.max(...known)
  })
}

/** A trade's own figures by «آمار»'s rule: open while anything of it is open (`isOpenTrade`), then `tradeOutcome`'s. */
function realFigures(db: Db, accountId: string, cards: readonly Card[], instrumentOf: (symbol: string) => Instrument | null): (tradeId: string) => SignalReal {
  const byId = new Map(cards.map((card) => [card.id, card]))
  const settling = listSettlingCards(db, accountId, cards.map((card) => card.id))
  return (tradeId) => {
    const card = byId.get(tradeId)
    if (card === undefined) return { state: 'NONE' }
    const its = settling.filter((one) => one.settles_card_id === card.id)
    if (isOpenTrade(card, its)) return { state: 'OPEN' }
    const outcome = tradeOutcome(card, its, (card.symbol === null ? null : instrumentOf(card.symbol)) ?? undefined)
    return outcome.state === 'open' ? { state: 'OPEN' } : { state: 'CLOSED', net_minor: outcome.net_minor, r_hundredths: outcome.r_hundredths }
  }
}

function memo<T>(compute: (key: string) => T): (key: string) => T {
  const seen = new Map<string, T>()
  return (key) => {
    if (!seen.has(key)) seen.set(key, compute(key))
    return seen.get(key) as T
  }
}
