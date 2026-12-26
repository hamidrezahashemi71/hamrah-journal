import { brokerStampIso } from '../broker-clock.ts'
import { riskBudgetMinor } from '../risk.ts'
import { isLive, type ExecutorOrder } from '../schemas/executor-order.ts'
import { instrumentOf, liveRiskMinor, perTradeRiskBp } from './budget.ts'
import type { Deal } from '../schemas/deal.ts'
import type { DayFigures, Drawdown } from './day-figures.ts'
import { dayStopOf, type ClosedTrade } from './day-stop.ts'
import type { GuardFacts } from './facts.ts'
import { symbolRealizedMinor } from './symbol-day.ts'
import { brokerWeekStart, weekKilled, weekRHundredths } from './week-kill.ts'

/**
 * **The ceiling of a new plan's risk, per symbol — the chat's own** (SIZE-CEIL-1, D-1252; `risk_state.py`, SCAN-2_PLAN rev B
 * §C2). Pure. The smallest of four, each a share of the balance at broker-day start (SOD), a tie named in this order:
 *
 *   FRAME        the symbol's risk per trade (never above the account's; half while R8 is active, as S3 reads it)
 *   SYMBOL_DAY   the symbol's day cap      − its realized loss today, wins offsetting losses
 *   ACCOUNT_DAY  the account's day cap     − the day's realized loss, the same way
 *   OPEN_RISK    the open-risk cap         − positions to their current stop (distance only) − orders SENT or PLACED
 *
 * A cap he has not set is no term. **It is a minimum, so a term added later can only tighten it.**
 *
 * `NO_PLAN`, in the script's order: the day stop; a ceiling below `plan_min_bp` (or at nothing); then the symbol's weekly kill.
 * **What is known wins over what is not**: a day that has ended, or a known term already below the least, is no plan even while
 * the open risk cannot be read. `UNKNOWN` otherwise: nothing read; a symbol with no frame of his; a close of today that has no
 * card (the day's losing trades and the symbol's R are read from the cards — his ruling of 2026-12-26: never «open»); a
 * position with no stop, or one the journal cannot price — never counted as nothing (the script counts it 0).
 *
 * **Nothing here refuses anything**: no gate and no guard rule reads it. S4 also takes off the symbol's open risk and S10 one
 * side's live order, so a size within the ceiling can still be refused at the send.
 */
export type CeilingLimit = 'FRAME' | 'SYMBOL_DAY' | 'ACCOUNT_DAY' | 'OPEN_RISK'

export interface Ceiling {
  readonly symbol: string
  readonly state: 'SIZED' | 'NO_PLAN' | 'UNKNOWN'
  /** The smallest known term. Signed: below zero is how far past its cap the day is. Null on UNKNOWN, or with no term known. */
  readonly money_minor: number | null
  /** The same as basis points of SOD, floored: never said higher than it is. */
  readonly bp: number | null
  readonly limit: CeilingLimit | null
  readonly no_plan: 'BELOW_MIN' | 'DAY_STOP' | 'WEEK_KILL' | null
  readonly unknown: 'NO_READ' | 'NO_FRAME' | 'CLOSE_WITHOUT_CARD' | 'OPEN_RISK_UNKNOWN' | null
  /** The symbol's R since Monday, broker; null when no trade with an R closed, or a close of today on it has no card. */
  readonly week_r_hundredths: number | null
}

/** One losing event of the day, as the page says it. */
export interface DayLoss {
  readonly symbol: string
  readonly direction: 'LONG' | 'SHORT'
  /** The broker's stamp of its first close. */
  readonly closed_broker: string
  readonly net_minor: number
  readonly trades: number
}

export interface Ceilings {
  readonly day_losses: readonly DayLoss[]
  /** Today's closing deals that no card holds. Above 0, `day_losses` is what is known of the day and not the whole of it. */
  readonly closes_without_card: number
  /** The broker's stamp of the close that ended the day for new plans; null while it is open. */
  readonly day_stop_at: string | null
  /** One per instrument the account defines, in its order. */
  readonly symbols: readonly Ceiling[]
}

export interface CeilingInput {
  readonly facts: GuardFacts
  readonly figures: DayFigures | null
  readonly drawdown: Drawdown | null
  /** The #trades closed since the broker week's Monday, today's among them, oldest opening first. */
  readonly closed: readonly ClosedTrade[]
  /** Today's closing deals that no live card holds. */
  readonly withoutCard: readonly Pick<Deal, 'symbol'>[]
  /** The account's executor orders not yet at an end. */
  readonly orders: readonly Pick<ExecutorOrder, 'status' | 'risk_minor'>[]
}

export function ceilingsOf(input: CeilingInput): Ceilings {
  const { facts, closed } = input
  const from = brokerWeekStart(facts.dayStartUnix)
  const week = closed.filter((trade) => trade.closed_broker_unix >= from)
  const stop = dayStopOf(week.filter((trade) => trade.closed_broker_unix >= facts.dayStartUnix), {
    losses: facts.settings.day_stop_losses, groupSeconds: facts.settings.day_stop_group_seconds,
  })
  return {
    day_losses: stop.events.map((event) => ({
      symbol: event.symbol, direction: event.direction, closed_broker: brokerStampIso(event.first_broker_unix), net_minor: event.net_minor, trades: event.trades,
    })),
    closes_without_card: input.withoutCard.length,
    day_stop_at: stop.ended_broker_unix === null ? null : brokerStampIso(stop.ended_broker_unix),
    symbols: [...facts.instruments.keys()].map((symbol) => ceilingOf(input, symbol, week, stop.ended_broker_unix !== null)),
  }
}

/** One term: what is left of a cap. `exact` is `bp × SOD − used × 10,000`, so two terms compare with nothing rounded. */
interface Room {
  readonly limit: CeilingLimit
  readonly exact: number
  readonly money_minor: number
}

const BASIS_POINTS = 10_000

function roomOf(limit: CeilingLimit, capBp: number | null, usedMinor: number, sodMinor: number): Room[] {
  if (capBp === null) return []
  return [{ limit, exact: exactly(capBp * sodMinor) - exactly(usedMinor * BASIS_POINTS), money_minor: riskBudgetMinor(capBp, sodMinor) - usedMinor }]
}

function exactly(value: number): number {
  if (!Number.isSafeInteger(value)) throw new Error(`a ceiling's term is too large to compute exactly: ${String(value)}`)
  return value
}

const lossOf = (realizedMinor: number): number => Math.max(0, -realizedMinor)

function ceilingOf(input: CeilingInput, symbol: string, week: readonly ClosedTrade[], dayEnded: boolean): Ceiling {
  const { facts, figures, drawdown } = input
  const weekKnown = input.withoutCard.every((deal) => deal.symbol !== symbol)
  const said = { symbol, week_r_hundredths: weekKnown ? weekRHundredths(week, symbol) : null }
  const unknown = (why: NonNullable<Ceiling['unknown']>): Ceiling => ({ ...said, state: 'UNKNOWN', money_minor: null, bp: null, limit: null, no_plan: null, unknown: why })
  // R8 is read with the day: without the history its halving cannot be told, so nothing is sized from half a reading.
  if (facts.today === null || figures === null || drawdown === null) return unknown('NO_READ')

  const sod = figures.balance_at_day_start_minor
  const instrument = facts.instruments.get(symbol)
  const framed = instrument !== undefined && instrument.risk_per_trade_bp !== null
  const open = openRiskMinor(input)
  const rooms: Room[] = !framed ? [] : [
    ...roomOf('FRAME', perTradeRiskBp(facts, drawdown, symbol), 0, sod),
    ...roomOf('SYMBOL_DAY', instrument.day_loss_max_bp, lossOf(symbolRealizedMinor(facts.today.deals, symbol)), sod),
    ...roomOf('ACCOUNT_DAY', facts.limits.daily_loss_max_bp, lossOf(figures.realized_minor), sod),
    ...(open === null ? [] : roomOf('OPEN_RISK', facts.settings.prop_open_risk_max_bp, open, sod)),
  ]
  // The first of the smallest: `<` alone keeps the script's order on a tie.
  const least = rooms.reduce<Room | null>((best, room) => (best === null || room.exact < best.exact ? room : best), null)
  const figure = { money_minor: least?.money_minor ?? null, bp: least === null ? null : Math.floor(least.exact / sod), limit: least?.limit ?? null }
  const noPlan = (why: NonNullable<Ceiling['no_plan']>): Ceiling => ({ ...said, ...figure, state: 'NO_PLAN', no_plan: why, unknown: null })

  if (dayEnded) return noPlan('DAY_STOP')
  const { plan_min_bp } = facts.settings
  if (least !== null && (least.money_minor <= 0 || (plan_min_bp !== null && least.exact < exactly(plan_min_bp * sod)))) return noPlan('BELOW_MIN')
  if (weekKilled(said.week_r_hundredths, facts.settings.week_kill_r_hundredths)) return noPlan('WEEK_KILL')
  if (!framed) return unknown('NO_FRAME')
  // A loss nobody has counted could be the one that ends the day, or the symbol's week.
  const { day_stop_losses, week_kill_r_hundredths } = facts.settings
  if ((day_stop_losses !== null && input.withoutCard.length > 0) || (week_kill_r_hundredths !== null && !weekKnown)) return unknown('CLOSE_WITHOUT_CARD')
  if (open === null && facts.settings.prop_open_risk_max_bp !== null) return unknown('OPEN_RISK_UNKNOWN')
  return { ...said, ...figure, state: 'SIZED', no_plan: null, unknown: null }
}

/** Every open position to its current stop, distance only, and every order that is or may be in MetaTrader. Null: one is not known. */
function openRiskMinor({ facts, orders }: CeilingInput): number | null {
  let sum = orders.filter((order) => isLive(order.status)).reduce((total, order) => total + order.risk_minor, 0)
  for (const position of facts.positions) {
    const instrument = instrumentOf(position, facts.instruments)
    const risk = instrument === null ? null : liveRiskMinor(position, instrument)
    if (risk === null) return null
    sum += risk
  }
  return sum
}
