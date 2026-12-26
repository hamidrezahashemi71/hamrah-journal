import { DAY_SECONDS } from '../../broker-day.ts'
import type { ExecutorOrder } from '../../schemas/executor-order.ts'
import type { CeilingInput } from '../ceiling.ts'
import { dayFigures, drawdownOf } from '../day-figures.ts'
import type { ClosedTrade } from '../day-stop.ts'
import type { GuardInstrument } from '../symbol-frame.ts'
import { deal, facts, position } from '../test-facts.ts'

/**
 * **The equality test's cases, once** (SIZE-CEIL-1, D-1252; SCAN-2_PLAN rev B §C10). Not a test file. The same data is written
 * into the fixture journal the chat's `risk_state.py` was run on (`server/test-support/ceiling-day.ts`, one account a case) and
 * read into the pure ceiling's input here, so the two are judged on one day.
 *
 * Every account: the day's start 10,000.00 unless a case says another; XAUUSD 1.00 % a trade and 1.50 % a day, US500 0.50 %
 * (and SPX500, its other broker's name) and 1.50 %; the account's day 3.00 %; open risk 2.00 %; the four figures of 0097 at their defaults.
 */
export const CEILING_SOD_MINOR = 1_000_000
export const CEILING_LIMITS = { daily_loss_max_bp: 300, risk_pct_max_bp: 200, prop_open_risk_max_bp: 200 } as const
export const CEILING_INSTRUMENTS = {
  XAUUSD: { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: 100, day_loss_max_bp: 150 },
  US500: { price_scale: 100, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: 50, day_loss_max_bp: 150 },
  SPX500: { price_scale: 100, value_per_unit_minor: 1_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: 50, day_loss_max_bp: 150 },
  US30: { price_scale: 10, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null },
} as const satisfies Record<string, GuardInstrument>
export type CeilingSymbol = keyof typeof CEILING_INSTRUMENTS

export interface CaseTrade {
  readonly symbol: CeilingSymbol
  readonly direction: 'LONG' | 'SHORT'
  /** Broker times of the day the case is for, `HH:MM:SS`. */
  readonly opened: string
  /**
   * Its one closing deal; absent, nothing of it is closed. Its R is worked by hand from its net and its risk: the journal's
   * own is read from the card and held to it (`ceiling-trades.integration.test.ts`).
   */
  readonly closed?: { readonly at: string; readonly net_minor: number; readonly r_hundredths: number }
  /** Days before the case's day it was opened and closed on. */
  readonly daysBefore?: number
  /** Its risk to the stop when set, at one lot. Null: it has no stop. */
  readonly risk_minor: number | null
  /** What the opening deal cost: negative, or nothing. */
  readonly commission_minor: number
  /** Hundredths of a lot still open: all of it when nothing is closed, none when closed, unless the case says. */
  readonly open_hundredths?: number
}

export interface CaseOrder {
  readonly symbol: CeilingSymbol
  readonly direction: 'LONG' | 'SHORT'
  readonly status: Extract<ExecutorOrder['status'], 'SENT' | 'PLACED'>
  readonly risk_minor: number
}

export interface CeilingCase {
  /** What `--account` names: no id is a part of another. */
  readonly id: string
  readonly what: string
  readonly sod_minor?: number
  readonly trades?: readonly CaseTrade[]
  readonly orders?: readonly CaseOrder[]
  /** R8 is active: the journal reads it from MetaTrader, the script does not know it. */
  readonly drawdown?: true
  /** The journal has not read MetaTrader today: its newest day-start row is the day before's. */
  readonly stale?: true
  /** What the account defines, when not `CEILING_SYMBOLS`. */
  readonly symbols?: readonly CeilingSymbol[]
}

/** What an account defines unless its case says another. */
export const CEILING_SYMBOLS: readonly CeilingSymbol[] = ['XAUUSD', 'US500']
export const symbolsOf = (one: CeilingCase): readonly CeilingSymbol[] => one.symbols ?? CEILING_SYMBOLS

export const LOTS_HUNDREDTHS = 100
const xau = (direction: 'LONG' | 'SHORT', at: string, net_minor: number, r_hundredths: number, more: Partial<CaseTrade> = {}): CaseTrade =>
  ({ symbol: 'XAUUSD', direction, opened: '08:00:00', closed: { at, net_minor, r_hundredths }, risk_minor: 10_000, commission_minor: 0, ...more })

export const CEILING_CASES: readonly CeilingCase[] = [
  { id: 'CEIL 01', what: 'a flat day: each frame binds' },
  { id: 'CEIL 02', what: 'one XAUUSD loss of 1.20 %: its symbol room binds at 0.30', trades: [xau('LONG', '09:00:00', -12_000, -120)] },
  // The plan's case 3 had losses on both symbols, which are two events: the day stop answers before any room does. One loss of
  // 2.80 % leaves the day open, and US500 shows the account's room. The two-symbol day is a unit case with the day stop off.
  { id: 'CEIL 03', what: 'one XAUUSD loss of 2.80 %: the account room binds US500 at 0.20', trades: [xau('LONG', '09:00:00', -28_000, -280)] },
  {
    id: 'CEIL 04', what: 'a position and a PLACED order: the open room binds at 0.40',
    trades: [{ symbol: 'XAUUSD', direction: 'LONG', opened: '08:00:00', risk_minor: 10_000, commission_minor: 0 }],
    orders: [{ symbol: 'US500', direction: 'SHORT', status: 'PLACED', risk_minor: 6_000 }],
  },
  { id: 'CEIL 05', what: 'a win then a loss: the net counts, not the losses', trades: [xau('LONG', '09:00:00', 5_000, 50), xau('LONG', '10:00:00', -14_000, -140)] },
  { id: 'CEIL 06', what: 'a ceiling of 0.08 %: below the least', trades: [xau('LONG', '09:00:00', -14_200, -142)] },
  { id: 'CEIL 07a', what: 'two halves stopped 40 s apart count once', trades: [xau('SHORT', '09:00:00', -2_000, -20), xau('SHORT', '09:00:40', -2_000, -20)] },
  {
    id: 'CEIL 07b', what: 'and a third loss later ends the day',
    trades: [xau('SHORT', '09:00:00', -2_000, -20), xau('SHORT', '09:00:40', -2_000, -20), xau('SHORT', '10:30:00', -2_000, -20)],
  },
  { id: 'CEIL 07c', what: 'two losses 40 s apart on opposite sides count twice', trades: [xau('SHORT', '09:00:00', -2_000, -20), xau('LONG', '09:00:40', -2_000, -20)] },
  { id: 'CEIL 08', what: 'the weekly kill on XAUUSD alone (d5: the script flags, the journal says no plan)', trades: [xau('LONG', '09:00:00', -40_000, -400, { daysBefore: 1 })] },
  { id: 'CEIL 09', what: 'frame and symbol room tie at 1.00: the frame is named', trades: [xau('LONG', '09:00:00', -5_000, -50)] },
  { id: 'CEIL 10', what: 'rounding at a cent, on a start of 10,000.33', sod_minor: 1_000_033, trades: [xau('LONG', '09:00:00', -7_777, -78)] },
  { id: 'CEIL D1', what: 'R8 active: the journal halves the frame', drawdown: true },
  { id: 'CEIL D3', what: 'a position with no stop: the script counts 0, the journal does not know', trades: [{ symbol: 'XAUUSD', direction: 'LONG', opened: '08:00:00', risk_minor: null, commission_minor: 0 }] },
  { id: 'CEIL D4', what: 'an order SENT and not yet answered: the journal counts it', orders: [{ symbol: 'XAUUSD', direction: 'LONG', status: 'SENT', risk_minor: 18_000 }] },
  {
    id: 'CEIL D6', what: 'a symbol with no frame of his: the script takes 0.50, the journal none', symbols: ['XAUUSD', 'US500', 'US30'],
    trades: [{ symbol: 'US30', direction: 'LONG', opened: '08:00:00', closed: { at: '09:00:00', net_minor: 1_000, r_hundredths: 20 }, risk_minor: 5_000, commission_minor: 0 }],
  },
  {
    id: 'CEIL D7', what: 'an open position’s entry commission: the journal’s day has it at once, the script’s when it closes',
    trades: [xau('LONG', '09:00:00', -12_000, -120), { symbol: 'XAUUSD', direction: 'LONG', opened: '10:00:00', risk_minor: 1_000, commission_minor: -1_000 }],
  },
  {
    id: 'CEIL D8', what: 'a trade closed in part: the script reads it closed, the journal counts what is still open',
    trades: [{ symbol: 'XAUUSD', direction: 'LONG', opened: '08:00:00', closed: { at: '09:00:00', net_minor: 5_000, r_hundredths: 14 }, risk_minor: 36_000, commission_minor: 0, open_hundredths: 50 }],
  },
  { id: 'CEIL SP', what: 'an account with XAUUSD and SPX500, on a flat day: each frame binds', symbols: ['XAUUSD', 'SPX500'] },
  { id: 'CEIL ST', what: 'a stale day: the journal has not read MetaTrader today', stale: true },
]

/** All a case is made of, as one text: the golden keeps its SHA-256, so a changed case needs a new run of the script. */
export const ceilingCasesText = (): string => JSON.stringify([CEILING_SOD_MINOR, CEILING_LIMITS, CEILING_INSTRUMENTS, CEILING_SYMBOLS, LOTS_HUNDREDTHS, CEILING_CASES])

/** The entry and the stop that put `risk_minor` at risk on one lot: what a card and a position hold. */
export function pricesOf(trade: CaseTrade): { readonly entry_scaled: number; readonly stop_scaled: number | null } {
  const { price_scale, value_per_unit_minor } = CEILING_INSTRUMENTS[trade.symbol]
  const entry_scaled = 4_000 * price_scale
  if (trade.risk_minor === null) return { entry_scaled, stop_scaled: null }
  const distance = (trade.risk_minor * price_scale) / value_per_unit_minor
  if (!Number.isInteger(distance)) throw new Error(`${trade.symbol} cannot risk exactly ${String(trade.risk_minor)}`)
  return { entry_scaled, stop_scaled: trade.direction === 'LONG' ? entry_scaled - distance : entry_scaled + distance }
}

/** Hundredths of a lot of it still open. */
export const openOf = (trade: CaseTrade): number => trade.open_hundredths ?? (trade.closed === undefined ? LOTS_HUNDREDTHS : 0)

const secondsOf = (time: string): number => {
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number)
  return hours * 3600 + minutes * 60 + seconds
}
export const brokerUnixOf = (dayStart: number, trade: CaseTrade, time: string): number => dayStart - (trade.daysBefore ?? 0) * DAY_SECONDS + secondsOf(time)

function closedTradeOf(trade: CaseTrade, dayStart: number): ClosedTrade[] {
  if (trade.closed === undefined) return []
  const { at, net_minor, r_hundredths } = trade.closed
  return [{ symbol: trade.symbol, direction: trade.direction, closed_broker_unix: brokerUnixOf(dayStart, trade, at), net_minor: net_minor + trade.commission_minor, r_hundredths }]
}

/** The case as the guard would hand it to the ceiling at noon of the broker day that begins at `dayStart`. */
export function ceilingInputOf(one: CeilingCase, dayStart: number): CeilingInput {
  const trades = one.trades ?? []
  const today = trades.filter((trade) => (trade.daysBefore ?? 0) === 0)
  const deals = today.flatMap((trade) => [
    deal({ entry: 'IN', symbol: trade.symbol, commission_minor: trade.commission_minor, broker_time_unix: brokerUnixOf(dayStart, trade, trade.opened) }),
    ...(trade.closed === undefined ? [] : [deal({ entry: 'OUT', symbol: trade.symbol, profit_minor: trade.closed.net_minor, broker_time_unix: brokerUnixOf(dayStart, trade, trade.closed.at) })]),
  ])
  const positions = trades.filter((trade) => openOf(trade) > 0).map((trade) => {
    const { entry_scaled, stop_scaled } = pricesOf(trade)
    return position({
      symbol: trade.symbol, direction: trade.direction, volume_lots_hundredths: openOf(trade), price_scale: CEILING_INSTRUMENTS[trade.symbol].price_scale,
      entry_scaled, stop_scaled, opened_broker_time_unix: brokerUnixOf(dayStart, trade, trade.opened),
    })
  })
  const { prop_open_risk_max_bp, ...limits } = CEILING_LIMITS
  const judged = {
    ...facts({
      sod_minor: one.sod_minor ?? CEILING_SOD_MINOR, deals, positions, limits, settings: { prop_open_risk_max_bp },
      instruments: new Map<string, GuardInstrument>(symbolsOf(one).map((symbol) => [symbol, CEILING_INSTRUMENTS[symbol]])),
      ...(one.stale === true ? { today: 'unread' as const } : {}),
      // R8 at 3 %: a peak 400.00 above the day's start is past it.
      ...(one.drawdown === true ? { history: { pnl_minor: 0, peak_pnl_minor: 40_000 } } : {}),
    }),
    dayStartUnix: dayStart, brokerNowUnix: dayStart + DAY_SECONDS / 2,
  }
  const figures = dayFigures(judged)
  return { facts: judged, figures, drawdown: drawdownOf(judged, figures), closed: trades.flatMap((trade) => closedTradeOf(trade, dayStart)), withoutCard: [], orders: one.orders ?? [] }
}
