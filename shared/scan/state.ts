import { decimalsFor, formatScaled } from '../price.ts'
import { brokerTimeText } from './bars-csv.ts'
import type { EndedFacts, JournalFacts, LiveFacts, NotConnectedFacts, PlanFacts, PositionFacts, RiskFacts, TradeFacts } from './facts.ts'
import { SCAN_FORMAT, SCAN_SCHEMA_VERSION, ScanStateSchema, type ScanState } from './schema.ts'
import { brokerTextAt, instantText, lots, mapOrNull, money, moneyOrNull, msOfBrokerTime, percent, priceOrNull, rMultiple } from './units.ts'

/**
 * **The market snapshot's state, composed** (SCAN-1, D-1193; the plan's §4.2, §5) — pure: the look's facts in, the file's
 * object out, parsed against `ScanStateSchema` before it is answered, so nothing outside the contract can be written. Every
 * moment from the look's ONE pair of offsets; every figure from an integer. `left` is the budget less what is used, SIGNED —
 * a day over its budget says so. The key order is the schema's, in every status.
 */
const HEADER = { format: SCAN_FORMAT, schema: SCAN_SCHEMA_VERSION, mode: 'WORK' } as const

/** The file's text: UTF-8 JSON, two-space indented, LF, a trailing newline, no BOM. */
export function stateJson(state: ScanState): string {
  return `${JSON.stringify(state, null, 2)}\n`
}

export function liveState(facts: LiveFacts): ScanState {
  const at = (ms: number): string => instantText(ms, facts.clock.localOffsetMinutes)
  const scale = facts.symbol.priceScale
  const { quote, forming, account } = facts
  return ScanStateSchema.parse({
    ...HEADER, status: 'LIVE', status_reason: null, ...when(facts),
    clock: clockOf(facts), connection: connectionOf(facts),
    account: { login: account.login, currency: account.currency, type: account.type, balance: money(account.balanceMinor), equity: money(account.equityMinor), read_at: at(account.readAtMs) },
    symbol: symbolOf(facts),
    quote: mapOrNull(quote, (one) => ({ bid: formatScaled(one.bidScaled, scale), ask: formatScaled(one.askScaled, scale), spread_points: one.askScaled - one.bidScaled, tick_at_broker: brokerTimeText(one.tickBrokerTime), read_at: at(one.readAtMs) })),
    forming_bar: mapOrNull(forming, (bar) => ({ time_broker: brokerTimeText(bar.time), open: formatScaled(bar.open, scale), high: formatScaled(bar.high, scale), low: formatScaled(bar.low, scale), close: formatScaled(bar.close, scale) })),
    bars: barsOf(facts), day: dayOf(facts), risk: riskOf(facts.risk, at),
    plans: facts.plans.map((plan) => planOf(plan, facts)), positions: facts.positions.map((position) => positionOf(position)),
    ...laterOf(facts),
  })
}

/** Not connected: the journal's own parts, and null for what only MetaTrader can say now (§5). */
export function notConnectedState(facts: NotConnectedFacts): ScanState {
  return ScanStateSchema.parse({
    ...HEADER, status: 'NOT_CONNECTED', status_reason: facts.reason, ...when(facts),
    clock: clockOf(facts), connection: connectionOf(facts), account: null, symbol: symbolOf(facts), quote: null, forming_bar: null,
    bars: barsOf(facts), day: dayOf(facts), risk: null, plans: facts.plans.map((plan) => planOf(plan, facts)), positions: null,
    ...laterOf(facts),
  })
}

/** Ended: the header alone — the login, the symbol's name, and when (§4.2). Every other part null, so no figure outlives it. */
export function endedState(facts: EndedFacts): ScanState {
  return ScanStateSchema.parse({
    ...HEADER, status: 'ENDED', status_reason: facts.reason, written_at: instantText(facts.writtenAtMs, facts.localOffsetMinutes),
    written_at_broker: facts.brokerOffsetMinutes === null ? null : brokerTextAt(facts.writtenAtMs, facts.brokerOffsetMinutes),
    clock: null, connection: null, account: { login: facts.login }, symbol: { name: facts.symbol }, quote: null, forming_bar: null,
    bars: null, day: null, risk: null, plans: null, positions: null, trades_today: null, levels: null, signals: null, day_calls: null, news: null,
  })
}

function when(facts: JournalFacts): { written_at: string; written_at_broker: string } {
  return { written_at: instantText(facts.writtenAtMs, facts.clock.localOffsetMinutes), written_at_broker: brokerTextAt(facts.writtenAtMs, facts.clock.brokerOffsetMinutes) }
}

function clockOf({ clock }: JournalFacts) {
  return {
    broker_offset_minutes: clock.brokerOffsetMinutes, local_offset_minutes: clock.localOffsetMinutes, broker_day: clock.brokerDay,
    market_closed_day: clock.marketClosedDay, day_starts_at: instantText(clock.dayStartsAtMs, clock.localOffsetMinutes), day_ends_at: instantText(clock.dayEndsAtMs, clock.localOffsetMinutes),
  }
}

function connectionOf({ connection, clock }: JournalFacts) {
  return { state: connection.state, last_read_at: mapOrNull(connection.lastReadAtMs, (ms) => instantText(ms, clock.localOffsetMinutes)) }
}

function symbolOf({ symbol }: JournalFacts) {
  return { name: symbol.name, digits: decimalsFor(symbol.priceScale), price_scale: symbol.priceScale }
}

/** `rows` and the range name what is ON DISK — after a refused rename, the old file's (§4.3). */
function barsOf({ bars, clock }: JournalFacts) {
  const first = bars.onDisk[0]
  const last = bars.onDisk.at(-1)
  return {
    file: bars.file, rows: bars.onDisk.length, from_broker: mapOrNull(first ?? null, (bar) => brokerTimeText(bar.time)),
    last_closed_broker: mapOrNull(last ?? null, (bar) => brokerTimeText(bar.time)), state: bars.state, unread_reason: bars.unreadReason,
    write_refused: bars.writeRefused, read_at: mapOrNull(bars.readAtMs, (ms) => instantText(ms, clock.localOffsetMinutes)),
  }
}

function dayOf({ day, clock }: JournalFacts) {
  const at = (ms: number): string => instantText(ms, clock.localOffsetMinutes)
  return {
    stopped: mapOrNull(day.stoppedAtMs, (ms) => ({ at: at(ms) })),
    paused: mapOrNull(day.paused, (pause) => ({ since: at(pause.sinceMs), until: at(pause.untilMs), span: pause.span })),
    mood_gate: mapOrNull(day.moodGateAtMs, (ms) => ({ at: at(ms) })),
    live_orders: day.liveOrders,
  }
}

function riskOf(risk: RiskFacts, at: (ms: number) => string) {
  const budget = risk.budget
  const known = budget?.used.state === 'known' ? budget.used : null
  const budgetMinor = budget?.budget_minor ?? null
  const ceiling = (one: { limit_minor: number; used_minor: number; room_minor: number | null } | null) =>
    mapOrNull(one, (c) => ({ limit: money(c.limit_minor), used: money(c.used_minor), room: moneyOrNull(c.room_minor) }))
  return {
    read_at: at(risk.readAtMs), budget: moneyOrNull(budgetMinor), used: moneyOrNull(known?.used_minor ?? null), open_risk: moneyOrNull(known?.open_risk_minor ?? null),
    left: budgetMinor === null || known === null ? null : money(budgetMinor - known.used_minor), halved: budget?.halved ?? false,
    lock: mapOrNull(budget?.lock ?? null, (lock) => ({ state: lock.state, trigger: money(lock.trigger_minor), level: money(lock.level_minor) })),
    day_pnl: moneyOrNull(risk.dayPnlMinor), balance_at_day_start: moneyOrNull(risk.balanceAtDayStartMinor), trades: risk.trades,
    prop: mapOrNull(risk.prop, (prop) => ({ daily: ceiling(prop.daily?.ceiling ?? null), total: ceiling(prop.total) })),
    unavailable: [...risk.unavailable],
    size_ceiling: mapOrNull(risk.sizeCeiling, (one) => ({
      state: one.state, money: moneyOrNull(one.money_minor), pct: mapOrNull(one.bp, percent), limit: one.limit, no_plan: one.no_plan, unknown: one.unknown,
      week_r: mapOrNull(one.week_r_hundredths, rMultiple), day_losses: one.dayLosses,
    })),
  }
}

function planOf(plan: PlanFacts, { clock }: JournalFacts) {
  const orderOf = (order: PlanFacts['executor']) =>
    mapOrNull(order, (one) => ({ status: one.status, order_ticket: one.orderTicket, expires_broker: broker(one.expiresBrokerTime), cancel_price: price(one.cancelPriceScaled), may_be_live: one.mayBeLive }))
  const price = (scaled: number | null): string | null => priceOrNull(scaled, plan.priceScale)
  const broker = (time: number | null): string | null => mapOrNull(time, brokerTimeText)
  return {
    ref: plan.ref, symbol: plan.symbol, side: plan.side, entry_type: plan.entryType, order_type: plan.orderType,
    entry: price(plan.entryScaled), stop: price(plan.stopScaled), target: price(plan.targetScaled), lots: mapOrNull(plan.lotsHundredths, lots),
    risk_pct: mapOrNull(plan.riskPctBp, percent), expiry_broker: broker(plan.expiryBrokerTime), structural_cancel: price(plan.structuralCancelScaled),
    invalidation: plan.invalidation === null || plan.priceScale === null ? null : { kind: plan.invalidation.kind, level: formatScaled(plan.invalidation.levelScaled, plan.priceScale) },
    play: plan.play, origin: { plan_source: plan.planSource, from_signal_broker: broker(plan.fromSignalBrokerTime) },
    written_at: instantText(plan.writtenAtMs, clock.localOffsetMinutes),
    executor: orderOf(plan.executor), target2: price(plan.target2Scaled),
    halves: mapOrNull(plan.halves, (halves) => halves.map((one) => ({ half: one.half, target: price(one.targetScaled), lots: mapOrNull(one.lotsHundredths, lots), executor: orderOf(one.executor) }))),
  }
}

function positionOf({ position, tradeRef, planRef }: PositionFacts) {
  const price = (scaled: number | null): string | null => priceOrNull(scaled, position.price_scale)
  return {
    ticket: position.ticket, symbol: position.symbol, side: position.direction, lots: lots(position.volume_lots_hundredths),
    entry: formatScaled(position.entry_scaled, position.price_scale), stop: price(position.stop_scaled), target: price(position.target_scaled),
    opened_broker: brokerTimeText(position.opened_broker_time_unix), profit: money(position.profit_minor), swap: money(position.swap_minor),
    trade_ref: tradeRef, plan_ref: planRef,
  }
}

function tradeOf(trade: TradeFacts, localOffsetMinutes: number) {
  const price = (scaled: number | null): string | null => priceOrNull(scaled, trade.priceScale)
  const at = (ms: number): string => instantText(ms, localOffsetMinutes)
  return {
    ref: trade.ref, plan_ref: trade.planRef, symbol: trade.symbol, side: trade.side, lots: mapOrNull(trade.lotsHundredths, lots),
    entry: price(trade.entryScaled), stop: price(trade.stopScaled), target: price(trade.targetScaled), avg_exit: price(trade.avgExitScaled),
    opened_at: at(trade.openedAtMs), closed_at: mapOrNull(trade.closedAtMs, at), state: trade.state === 'open' ? 'OPEN' : 'CLOSED',
    net: moneyOrNull(trade.netMinor), r: mapOrNull(trade.rHundredths, rMultiple), mfe_r: mapOrNull(trade.mfeRHundredths, rMultiple), mae_r: mapOrNull(trade.maeRHundredths, rMultiple),
    play: trade.play, setup_named_after_close: trade.namedAfterClose, pyramid: trade.pyramidId, leg: trade.legIndex,
  }
}

/** Today's trades, the day's levels and signals, his calls and the news — the journal's own, connected or not. */
function laterOf(facts: JournalFacts) {
  const { clock, symbol } = facts
  const at = (ms: number): string => instantText(ms, clock.localOffsetMinutes)
  const price = (scaled: number): string => formatScaled(scaled, symbol.priceScale)
  return {
    trades_today: facts.trades.map((trade) => tradeOf(trade, clock.localOffsetMinutes)),
    levels: mapOrNull(facts.levels, (levels) => ({ computed_at_broker: brokerTimeText(levels.computedAtBrokerTime), items: levels.items.map((item) => ({ source: 'prep', kind: item.kind, price: price(item.priceScaled) })) })),
    signals: facts.signals.map((one) => ({ source: 'shadow', time_broker: brokerTimeText(one.brokerTime), side: one.side, entry: price(one.entryScaled), stop: price(one.stopScaled), target: price(one.targetScaled), status: one.status, plan_ref: one.planRef })),
    day_calls: {
      proposal: mapOrNull(facts.dayCalls.proposal, (one) => ({ label: one.label, computed_at: at(one.computedAtMs) })),
      calls: facts.dayCalls.calls.map((call) => ({ context: call.context, set_at: at(call.setAtMs), source: call.source })),
    },
    news: {
      calendar: facts.news.calendar, calendar_written_at: mapOrNull(facts.news.writtenAtMs, at),
      events: facts.news.events.map((event) => ({
        at_broker: brokerTimeText(event.brokerTime), at: at(msOfBrokerTime(event.brokerTime, clock.brokerOffsetMinutes)), currency: event.currency, name: event.name, importance: event.importance,
        window_from_broker: brokerTimeText(event.windowFromBrokerTime), window_to_broker: brokerTimeText(event.windowToBrokerTime),
      })),
    },
  }
}
