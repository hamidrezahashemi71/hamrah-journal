import { brokerMidnight } from '../broker-day.ts'
import type { Deal } from '../schemas/deal.ts'
import { DEFAULT_GUARD_SETTINGS } from '../schemas/guard-settings.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { Alert, Fired, GuardFacts } from './facts.ts'
import type { GuardInstrument } from './symbol-frame.ts'

/**
 * **The account every live-guard test is worked against by hand.** Not a test file itself: three of them share it.
 *
 *   balance at broker-day start   10,000.00
 *   daily loss limit   2%  →  200.00          per-trade risk   1%  →  100.00
 *   XAUUSD   price scale 100, 100.00 per 1.00 of price per 1.00 lot   (so 0.15 lot × 12.70 = 190.50, his 10-06 trade)
 *
 * The broker day is 2026-10-12 and "now" is its noon, on the broker's clock. Broker +03:00, Tehran +03:30.
 */
export const DAY_START = brokerMidnight('2026-10-12')
export const NOON = DAY_START + 12 * 3600

/** A broker time as the instant it was, on this fixture's broker clock (UTC+3, `brokerOffsetMinutes: 180`). */
export const instantOfBroker = (brokerTimeUnix: number): string => new Date((brokerTimeUnix - 180 * 60) * 1000).toISOString()
export const SOD_BALANCE_MINOR = 1_000_000

/** No risk frame of his (0094): every case before RISK-FRAME-1 reads the account's limit alone, as it always did. */
export const GOLD: GuardInstrument = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null }

let serial = 0
const next = (): number => (serial += 1)

/** A deal of today. An opening deal moves the balance by its commission alone; a closing one by its profit too. */
export function deal(overrides: Partial<Deal> & Pick<Deal, 'entry'>): Deal {
  const number = 342_000_000 + next()
  return {
    ticket: `DEAL:${String(number)}`, order: number, position_id: number, symbol: 'XAUUSD', deal_type: 'BUY',
    price_scale: 100, price_scaled: 415_000, volume_lots_hundredths: 5, commission_minor: 0, swap_minor: 0, profit_minor: 0,
    fee_minor: 0, broker_time_unix: NOON - 3600, ...overrides,
  }
}

/** An open long of 0.05 lot at 4150.00 with its stop 10.00 below — 50.00 at risk — opened ten minutes ago. */
export function position(overrides: Partial<LivePosition> = {}): LivePosition {
  return {
    ticket: `POSITION:${String(386_000_000 + next())}`, symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5,
    price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null, profit_minor: 0, swap_minor: 0,
    opened_broker_time_unix: NOON - 600, ...overrides,
  }
}

/**
 * The facts at noon. `deals` are today's; the balance is derived from them so every case starts the day at exactly
 * 10,000.00, and `floating_minor` is what the open positions add to the equity.
 */
export function facts(overrides: {
  deals?: Deal[]
  /** Closings of the 24 hours before the day start — what R5 looks back into. */
  closingsBefore?: Deal[]
  /** Opening deals older than today, of positions still open — what a held position's exit cost is read from. */
  openingsBefore?: Deal[]
  /** Every older deal on a symbol with a position open now — what a held leg's pyramid is made out from. */
  dealsBefore?: Deal[]
  stops?: GuardFacts['stops']
  /** The balance the broker day started at, when a case is worked on another account than the 10,000.00 one. */
  sod_minor?: number
  /** The journal account's initial balance (R31's static base). By default the day's start balance. */
  initial_minor?: number
  positions?: LivePosition[]
  floating_minor?: number
  deposits_minor?: number
  /** When the deposit was paid in, on the broker's clock. By default an hour after the day start. */
  deposit_at?: number
  /** The account was first funded today: the read holds nothing older than the day start (D-829). */
  opened_today?: boolean
  today?: 'unread'
  history?: GuardFacts['history']
  limits?: Partial<GuardFacts['limits']>
  settings?: Partial<GuardFacts['settings']>
  /** The legs the guard already recorded (`pyramid_legs`). */
  legs?: GuardFacts['legs']
  /** Whether each closed position's `#trade` holds a reason (R17). */
  trades?: GuardFacts['trades']
  /** The account's either/or groups, as position numbers (R20). */
  scenarios?: GuardFacts['scenarios']
  /** The day's context calls (R25, R26). By default one RANGE call at the day's start, every symbol's: no case of R1–R24 is about it. */
  contexts?: GuardFacts['contexts']
  /** The day's moods (R29). By default none: no case before GREEN-2 is about them. */
  moods?: GuardFacts['moods']
  /** The account's instruments. By default gold alone, with no frame (RISK-FRAME-1's cases name theirs). */
  instruments?: GuardFacts['instruments']
  now?: number
} = {}): GuardFacts {
  // The baseline day, spelled out: no deals, nothing paid in, nothing floating. A case overrides what it is about.
  const day = { deals: [] as Deal[], deposits_minor: 0, floating_minor: 0, ...overrides }
  const { deals, deposits_minor: deposits } = day
  const moved = deals.reduce((sum, one) => sum + one.profit_minor + one.commission_minor + one.swap_minor + one.fee_minor, 0)
  const balance_minor = (overrides.sod_minor ?? SOD_BALANCE_MINOR) + moved + deposits
  return {
    brokerNowUnix: overrides.now ?? NOON,
    dayStartUnix: DAY_START,
    brokerOffsetMinutes: 180,
    localOffsetMinutes: 210,
    account: { balance_minor, equity_minor: balance_minor + day.floating_minor },
    initialBalanceMinor: overrides.initial_minor ?? overrides.sod_minor ?? SOD_BALANCE_MINOR,
    positions: overrides.positions ?? [],
    today: overrides.today === 'unread' ? null : {
      deals,
      closingsBefore: overrides.closingsBefore ?? [],
      openingsBefore: overrides.openingsBefore ?? [],
      dealsBefore: overrides.dealsBefore ?? overrides.openingsBefore ?? [],
      balanceDeals: deposits === 0 ? [] : [{ ticket: 'DEAL:400000001', broker_time_unix: overrides.deposit_at ?? DAY_START + 3600, amount_minor: deposits }],
      anythingBefore: overrides.opened_today !== true,
    },
    history: overrides.history === undefined ? { pnl_minor: 0, peak_pnl_minor: 0 } : overrides.history,
    instruments: overrides.instruments ?? new Map([['XAUUSD', GOLD]]),
    limits: { daily_loss_max_bp: 200, risk_pct_max_bp: 100, ...overrides.limits },
    // The budget and the profit lock are off here: this is the account R1–R8 were worked against, and each case of
    // theirs still reads exactly what it read. A budget case switches them on by name.
    settings: { ...DEFAULT_GUARD_SETTINGS, budget_bp: null, lock_trigger_bp: null, lock_level_bp: null, ...overrides.settings },
    stops: overrides.stops ?? { state: 'read', widenings: [] },
    legs: overrides.legs ?? [],
    trades: overrides.trades ?? new Map(),
    scenarios: overrides.scenarios ?? [],
    contexts: overrides.contexts ?? [{ symbol: null, context: 'RANGE', set_at: instantOfBroker(DAY_START) }],
    moods: overrides.moods ?? [],
  }
}

/** An alert as `alert_events` would hand it back on the next tick. */
export const firedFrom = (alerts: readonly Alert[], at: number = NOON): Fired[] =>
  alerts.map((alert) => ({ rule: alert.rule, subject: alert.subject, step: alert.step, broker_time_unix: at, measured: alert.measured }))
