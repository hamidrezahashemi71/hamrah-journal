import { brokerUnixOfStamp } from '../../shared/broker-clock.ts'
import { callsFor } from '../../shared/day-context/alignment.ts'
import { dayEndMs, dayMinuteMs, effectiveEndMs, type DayEdge } from '../../shared/day-pause/rule.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { isMarketClosedDay } from '../../shared/market-closed.ts'
import { NEWS_LEAD_MINUTES, NEWS_WINDOW_AFTER_MINUTES } from '../../shared/news/news-alerts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DayFacts, JournalFacts, LookClock, Played, PositionFacts, TradeFacts } from '../../shared/scan/facts.ts'
import { msOfBrokerTime } from '../../shared/scan/units.ts'
import type { LivePosition } from '../../shared/schemas/live.ts'
import type { Db } from '../db/connection.ts'
import { dayFacts } from '../domain/day-review/facts.ts'
import { dayTradeRows, type DayTradeRow } from '../domain/day-export/trade-rows.ts'
import { readDayReviewInput } from '../http/day-review-input.ts'
import { todayOf } from '../http/day-rules-today.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { newsDayOf } from '../live/news-day.ts'
import { calendarStateAt } from '../live/news.ts'
import { positionRefsOf, refsOfCards } from '../repository/card-refs.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { listInstruments } from '../repository/instruments.ts'
import { daySymbolFor } from '../repository/latest-symbol.ts'
import { listPrepLevels, listPrepRunsOfDay } from '../repository/prep.ts'
import { listNamedAfterClose } from '../repository/setup-history.ts'
import { listAllSetups } from '../repository/setups.ts'
import { plansOfSignals } from '../repository/signal-plans.ts'
import { listSignalsOfDay } from '../repository/signals.ts'
import { openPlansOf, playsOf } from './read-plans.ts'

/**
 * **The journal's own parts of one look** (SCAN-1 commit 4, D-1194; the plan's §1.6) — through core's readers and nothing
 * else, as the AI module's context pack reads its day: `readDayReviewInput` + `dayFacts` and the lifted trade rows, never
 * `readDayExport` (null on a day with no card; it also reads the conversation, revisions and tags). Figures only, in the
 * journal's own units — the composer prints them (§6): no card text, note, tag, his reason or his mood is read into a fact.
 * Card kinds are the registry's (`isPlan`, `CARD_KINDS`), never a literal.
 */
export interface DaySpot {
  readonly account: Account
  /** The day by the look's ONE clock reading (`dayEdgeOf`), and the broker's offset it was read with. */
  readonly edge: DayEdge
  readonly offsetMinutes: number
  readonly symbol: { readonly name: string; readonly priceScale: number }
  readonly nowMs: number
}

/** The day's symbol by the 2026-10-28 rule as SIG-A applies it: the 09:30 proposal's, else the account's latest (`daySymbolFor`). */
export function symbolOfDay(db: Db, account: Account, brokerDay: string): string | null {
  return getContextProposal(db, account.id, brokerDay)?.symbol ?? daySymbolFor(db, account)
}

/** The symbol's scale on this account — its own definition (C4); null when the account does not define it. */
export function scaleOf(db: Db, accountId: string, symbol: string): number | null {
  return definitionFor(listInstruments(db, accountId), symbol)?.price_scale ?? null
}

/** The look's clock: one pair of offsets, and the day's edges by the same reading. */
export function lookClockOf(edge: DayEdge, offsetMinutes: number, localOffsetMinutes: number): LookClock {
  return {
    brokerOffsetMinutes: offsetMinutes, localOffsetMinutes, brokerDay: edge.day, marketClosedDay: isMarketClosedDay(edge.day),
    dayStartsAtMs: dayMinuteMs(edge, 0), dayEndsAtMs: dayEndMs(edge),
  }
}

/** Everything of `JournalFacts` the journal itself holds for the day — the parts written connected or not. */
export type JournalParts = Pick<JournalFacts, 'day' | 'plans' | 'trades' | 'levels' | 'signals' | 'dayCalls' | 'news'>

export function readJournalParts(db: Db, calendar: CalendarSource, spot: DaySpot): JournalParts {
  const { account, edge } = spot
  const plays = playsOf(listAllSetups(db))
  const signals = listSignalsOfDay(db, account.id, edge.day)
  const links = plansOfSignals(db, account.id, signals.map((signal) => signal.id))
  const news = newsDayOf(db, calendar, account, edge.day)
  return {
    day: dayOf(db, account, spot.nowMs),
    plans: openPlansOf(db, account, spot, plays, new Map(links.map((link) => [link.card_id, signals.find((one) => one.id === link.signal_id)?.signal_time ?? null]))),
    trades: tradesOf(db, account, edge.day, news, plays),
    levels: levelsOf(db, account.id, edge.day, spot.symbol.name),
    signals: signalsOf(db, account.id, signals.filter((one) => one.symbol === spot.symbol.name), links),
    dayCalls: callsOf(db, account.id, edge.day, spot.symbol.name),
    news: newsOf(calendar, account, spot, news),
  }
}

/** The day's stop, pause and mood gate as MOMENTS only — never his reason, his note or his mood (MINOR 2). */
function dayOf(db: Db, account: Account, nowMs: number): DayFacts {
  const today = todayOf(db, account, new Date(nowMs))
  const pause = today.pause
  return {
    stoppedAtMs: today.day_end === null ? null : Date.parse(today.day_end.at),
    paused: pause === null ? null : { sinceMs: Date.parse(pause.paused_at), untilMs: effectiveEndMs(pause), span: pause.span },
    moodGateAtMs: today.gate === null ? null : Date.parse(today.gate.at),
    liveOrders: today.live_orders,
  }
}

/** Today's trades as the export's rows give them — `readDayExport`'s own first two steps, without his tags or his edits. */
function tradesOf(db: Db, account: Account, day: string, news: ReturnType<typeof newsDayOf>, plays: ReadonlyMap<string, Played>): TradeFacts[] {
  const input = readDayReviewInput(db, account.id, day, news)
  const rows = dayTradeRows(input, dayFacts(input), listNamedAfterClose(db, account.id))
  const planRefs = new Map(input.linkedPlans.map((plan) => [plan.id, plan.ref]))
  return rows.flatMap((row) => tradeOf(row, planRefs, plays))
}

function tradeOf({ fact, card, priceScale, closedAt, namedAfterClose }: DayTradeRow, planRefs: ReadonlyMap<string, string | null>, plays: ReadonlyMap<string, Played>): TradeFacts[] {
  if (card.ref === null) return [] // written before refs: no name for a reader to hold it by
  return [{
    ref: card.ref, planRef: card.from_plan_card_id === null ? null : (planRefs.get(card.from_plan_card_id) ?? null), symbol: fact.symbol, side: fact.direction, priceScale,
    lotsHundredths: card.volume_lots_hundredths, entryScaled: card.entry_price_scaled, stopScaled: card.stop_price_scaled, targetScaled: card.target_price_scaled,
    avgExitScaled: card.avg_exit_price_scaled, openedAtMs: Date.parse(fact.occurred_at), closedAtMs: closedAt === null ? null : Date.parse(closedAt), state: fact.state,
    netMinor: fact.net_minor, rHundredths: fact.r_hundredths, mfeRHundredths: fact.mfe_r_hundredths, maeRHundredths: fact.mae_r_hundredths,
    play: fact.setup_id === null ? null : (plays.get(fact.setup_id) ?? null), namedAfterClose: fact.setup_id === null ? null : namedAfterClose,
    pyramidId: fact.pyramid_id, legIndex: fact.leg_index,
  }]
}

/** The 09:30 prep's levels of the file's symbol — the latest run of the day, as the indicator wrote it. */
function levelsOf(db: Db, accountId: string, day: string, symbol: string): JournalParts['levels'] {
  const run = listPrepRunsOfDay(db, accountId, day).filter((one) => one.symbol === symbol).at(-1)
  if (run === undefined) return null
  return { computedAtBrokerTime: brokerUnixOfStamp(run.computed_at_broker), items: listPrepLevels(db, run.id).map((level) => ({ kind: level.kind, priceScaled: level.price_scaled })) }
}

function signalsOf(db: Db, accountId: string, signals: ReturnType<typeof listSignalsOfDay>, links: ReturnType<typeof plansOfSignals>): JournalParts['signals'] {
  const refs = refsOfCards(db, accountId, links.map((link) => link.card_id))
  const planOf = (signalId: string): string | null => {
    const link = links.find((one) => one.signal_id === signalId)
    return link === undefined ? null : (refs.get(link.card_id) ?? null)
  }
  return signals.map((one) => ({ brokerTime: one.signal_time, side: one.side, entryScaled: one.e1_scaled, stopScaled: one.sl_scaled, targetScaled: one.tp_scaled, status: one.status, planRef: planOf(one.id) }))
}

/**
 * The file's symbol's calls of the day, every one of them (D-1225) — its own and any that names no symbol (`callsFor`),
 * never a call's note; and the proposal only when it is this symbol's.
 */
function callsOf(db: Db, accountId: string, day: string, symbol: string): JournalParts['dayCalls'] {
  const read = getContextProposal(db, accountId, day)
  const proposal = read?.symbol === symbol ? read : null
  // A call's source is null only on one made before 0075 — never one of today's.
  const calls = callsFor(listDayContexts(db, accountId, day), symbol).flatMap((call) => (call.source === null ? [] : [{ context: call.context, setAtMs: Date.parse(call.set_at), source: call.source }]))
  return { proposal: proposal === null ? null : { label: proposal.label, computedAtMs: Date.parse(proposal.computed_at) }, calls }
}

/** The broker day's releases of the account's currencies, each with the window R22/R23 read around it. */
function newsOf(calendar: CalendarSource, account: Account, spot: DaySpot, day: ReturnType<typeof newsDayOf>): JournalParts['news'] {
  const login = account.mt5_account_number
  const whole = login === null ? null : calendar.of(login)
  const brokerNow = Math.floor(spot.nowMs / 1000) + spot.offsetMinutes * 60
  const events = day.state === 'known' ? day.events : []
  return {
    calendar: calendarStateAt(whole, brokerNow),
    writtenAtMs: whole === null ? null : msOfBrokerTime(whole.written_unix, spot.offsetMinutes),
    events: events.map((event) => ({
      brokerTime: event.at_broker_unix, currency: event.currency, name: event.name, importance: event.importance,
      windowFromBrokerTime: event.at_broker_unix - NEWS_LEAD_MINUTES * 60, windowToBrokerTime: event.at_broker_unix + NEWS_WINDOW_AFTER_MINUTES * 60,
    })),
  }
}

/** The open positions of the guard's own read, each with the #trade and plan it was recorded as. */
export function positionsOf(db: Db, accountId: string, positions: readonly LivePosition[]): PositionFacts[] {
  const refs = positionRefsOf(db, accountId, positions.map((position) => position.ticket))
  return positions.map((position) => ({ position, tradeRef: refs.get(position.ticket)?.tradeRef ?? null, planRef: refs.get(position.ticket)?.planRef ?? null }))
}
