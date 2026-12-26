import { riskBudgetMinor, riskForVolumeMinor, type InstrumentSpec } from '../risk.ts'
import type { Deal } from '../schemas/deal.ts'
import type { LivePosition } from '../schemas/live.ts'
import type { DayFigures, Drawdown } from './day-figures.ts'
import { positionSubject, type GuardFacts } from './facts.ts'
import { effectiveRiskBp, symbolRiskBp } from './symbol-frame.ts'

/**
 * **The daily risk budget's figures — every formula of Addendum B §4 that part 1 uses, and nothing else computes
 * them** (5L-B1). Pure, integer minor units, and no multiplier of its own: a price distance becomes money only through
 * `riskForVolumeMinor` and the journal's instrument (D-252).
 *
 *   balance at day start   = `DayFigures`' — derived on every tick, never stored, and a deposit cannot move it
 *   B   budget             = budget % × balance at day start        halved when the day STARTED in drawdown (B10)
 *   realized loss          = max(0, −today's realized P/L)          commission, swap and fee are inside it
 *   live risk(p)           = max(0, entry → current stop) + what closing p will cost
 *   WC  risk used          = realized loss + Σ live risk(p)         the worst case if every stop is hit now
 *   R   room               = B − WC
 *   secured                = today's realized + Σ P/L of p at its current stop      what the stops lock (R13a)
 *
 * **This is the LIVE open risk, read from each position's current stop. It is the budget's alone**: a card's risk and
 * its R multiple come from the stop when set (D-299), and neither measure is ever read for the other
 * (`two-risk-measures.test.ts`).
 *
 * **Nothing is guessed.** A position with no stop, a symbol the journal has no instrument for, an opening deal that
 * is not in the read — each makes the risk used `unknown` with its reason, never a smaller number.
 */

export * from './pyramid-sizing.ts'

/** What is lost between the entry and the stop if it is hit now; null when the position has no stop. Never negative. */
export function liveRiskMinor(position: LivePosition, instrument: InstrumentSpec): number | null {
  if (position.stop_scaled === null) return null
  const losing = position.direction === 'LONG' ? position.stop_scaled < position.entry_scaled : position.stop_scaled > position.entry_scaled
  if (!losing) return 0
  return riskForVolumeMinor({
    instrument, entryScaled: position.entry_scaled, stopScaled: position.stop_scaled, volumeLotsHundredths: position.volume_lots_hundredths,
  })
}

/** The journal's instrument for a position — or a pending order (`exposure.ts`) — only when both agree on the price's scale. */
export function instrumentOf(position: Pick<LivePosition, 'symbol' | 'price_scale'>, instruments: ReadonlyMap<string, InstrumentSpec>): InstrumentSpec | null {
  const instrument = instruments.get(position.symbol)
  return instrument === undefined || instrument.price_scale !== position.price_scale ? null : instrument
}

/**
 * **What closing a position will cost: the commission its own opening deal paid, for the volume still open**
 * (Addendum v0.3 — a leg whose stop is at its entry still loses this). Read off the deal, never a rate (D-278), and
 * rounded up: a worst case is not rounded in his favour. Null when the opening deal is not in the read, or opened
 * less than is open now.
 */
export function exitCostMinor(position: LivePosition, openings: readonly Deal[]): number | null {
  const mine = openings.filter((deal) => positionSubject(deal.position_id) === position.ticket)
  const opened_hundredths = mine.reduce((sum, deal) => sum + deal.volume_lots_hundredths, 0)
  if (opened_hundredths < position.volume_lots_hundredths || opened_hundredths === 0) return null
  const paid_minor = Math.max(0, -mine.reduce((sum, deal) => sum + deal.commission_minor + deal.fee_minor, 0))
  return Math.ceil((paid_minor * position.volume_lots_hundredths) / opened_hundredths)
}

export type UnknownReason = 'no-stop' | 'unpriced' | 'exit-cost'

export type RiskUsed =
  | { readonly state: 'known'; readonly open_risk_minor: number; readonly used_minor: number }
  | { readonly state: 'unknown'; readonly reason: UnknownReason }

export type Secured =
  | { readonly state: 'known'; readonly secured_minor: number }
  | { readonly state: 'unknown'; readonly reason: UnknownReason }

export interface DayBudget {
  /** Addendum §4's `balance_sod`. */
  readonly balance_at_day_start_minor: number
  readonly day_pnl_minor: number
  readonly realized_loss_minor: number
  /** B. Null when he has set no budget. */
  readonly budget_minor: number | null
  /** The day began in drawdown, so B is half its setting (B10). Fixed for the day, as B is. */
  readonly halved: boolean
  readonly used: RiskUsed
  /** The profit lock's two amounts of the day. Null when he has set no lock. */
  readonly lock: { readonly trigger_minor: number; readonly level_minor: number } | null
  readonly secured: Secured
}

interface Leg {
  /** Entry → stop, as a loss; 0 when the stop is at the entry or beyond it. */
  readonly risk_minor: number
  /** Entry → stop as it would be booked: negative for a loss, positive for a locked profit. Swap and exit cost in it. */
  readonly at_stop_minor: number
}

const REASONS: readonly UnknownReason[] = ['no-stop', 'unpriced', 'exit-cost']

/** One open position's risk to its stop with the exit cost, or why it is not known — R9's leg, and R33's symbol room's (`symbol-day.ts`). */
export function legOf(position: LivePosition, facts: GuardFacts, openings: readonly Deal[]): Leg | UnknownReason {
  if (position.stop_scaled === null) return 'no-stop'
  const instrument = instrumentOf(position, facts.instruments)
  if (instrument === null) return 'unpriced'
  const exit_minor = exitCostMinor(position, openings)
  if (exit_minor === null) return 'exit-cost'

  const stop_scaled = position.stop_scaled
  const distance_minor = riskForVolumeMinor({
    instrument, entryScaled: position.entry_scaled, stopScaled: stop_scaled, volumeLotsHundredths: position.volume_lots_hundredths,
  })
  const losing = position.direction === 'LONG' ? stop_scaled < position.entry_scaled : stop_scaled > position.entry_scaled
  return {
    risk_minor: (losing ? distance_minor : 0) + exit_minor,
    at_stop_minor: (losing ? -distance_minor : distance_minor) + position.swap_minor - exit_minor,
  }
}

/**
 * **Did the broker day begin in drawdown?** R8's own test, on the closed balance as it stood at the day start — so the
 * answer cannot change during the day and B stays fixed (owner's ruling, 2026-10-10: the budget halves from the next
 * broker day; R4's per-trade limit keeps halving at once, D-388).
 */
export function startedInDrawdown(facts: GuardFacts, figures: DayFigures): boolean | null {
  if (facts.history === null) return null
  const limitBp = facts.settings.drawdown_max_bp
  const peak_balance_minor = figures.balance_at_day_start_minor - facts.history.pnl_minor + facts.history.peak_pnl_minor
  const drawdown_minor = facts.history.peak_pnl_minor - facts.history.pnl_minor
  return limitBp !== null && peak_balance_minor > 0 && drawdown_minor > 0 && drawdown_minor >= riskBudgetMinor(limitBp, peak_balance_minor)
}

/** Null unless today's deals and the history were both read: nothing here is guessed from the balance alone. */
export function dayBudget(facts: GuardFacts, figures: DayFigures | null): DayBudget | null {
  if (facts.today === null || figures === null) return null
  const halved = startedInDrawdown(facts, figures)
  if (halved === null) return null

  const { budget_bp, lock_trigger_bp, lock_level_bp } = facts.settings
  const sod_minor = figures.balance_at_day_start_minor
  const realized_loss_minor = Math.max(0, -figures.realized_minor)

  const openings = [...facts.today.openingsBefore, ...figures.openings]
  const legs = facts.positions.map((position) => legOf(position, facts, openings))
  const reason = REASONS.find((one) => legs.includes(one))
  const known = legs.filter((leg): leg is Leg => typeof leg !== 'string')
  const open_risk_minor = known.reduce((sum, leg) => sum + leg.risk_minor, 0)
  const at_stops_minor = known.reduce((sum, leg) => sum + leg.at_stop_minor, 0)

  return {
    balance_at_day_start_minor: sod_minor,
    day_pnl_minor: figures.day_pnl_minor,
    realized_loss_minor,
    budget_minor: budget_bp === null ? null : riskBudgetMinor(halved ? Math.floor(budget_bp / 2) : budget_bp, sod_minor),
    halved,
    used: reason === undefined ? { state: 'known', open_risk_minor, used_minor: realized_loss_minor + open_risk_minor } : { state: 'unknown', reason },
    lock: lock_trigger_bp === null || lock_level_bp === null ? null : {
      trigger_minor: riskBudgetMinor(lock_trigger_bp, sod_minor), level_minor: riskBudgetMinor(lock_level_bp, sod_minor),
    },
    secured: reason === undefined ? { state: 'known', secured_minor: figures.realized_minor + at_stops_minor } : { state: 'unknown', reason },
  }
}

/**
 * **The per-trade risk in money: the limit of the balance at day start, halved the moment R8 is active** (rule 15c,
 * D-404). On a named symbol the limit is the smaller of its own and the account's (RISK-FRAME-1, D-1207,
 * `symbol-frame.ts`); with no symbol, the account's own — S3's account clause and the panel's account figure. R4 judges
 * by it, a pyramid's first leg is sized by it. Null when neither limit is set.
 */
export function perTradeRiskMinor(facts: GuardFacts, figures: DayFigures, drawdown: Drawdown | null, symbol: string | null): number | null {
  const limitBp = perTradeRiskBp(facts, drawdown, symbol)
  return limitBp === null ? null : riskBudgetMinor(limitBp, figures.balance_at_day_start_minor)
}

/** The same limit as a share, R8's halving in it: a new plan's ceiling compares it with its other terms (SIZE-CEIL-1, D-1252). */
export function perTradeRiskBp(facts: GuardFacts, drawdown: Drawdown | null, symbol: string | null): number | null {
  const limitBp = effectiveRiskBp(symbolRiskBp(facts.instruments, symbol), facts.limits.risk_pct_max_bp)
  return limitBp !== null && drawdown?.active === true ? Math.floor(limitBp / 2) : limitBp
}

/** What a position's stop would book at a signed distance from its entry: positive is the profit side. */
function atDistanceMinor(position: LivePosition, instrument: InstrumentSpec, distanceScaled: number, exit_minor: number): number {
  const money_minor = riskForVolumeMinor({
    instrument, entryScaled: 0, stopScaled: Math.abs(distanceScaled), volumeLotsHundredths: position.volume_lots_hundredths,
  })
  return (distanceScaled < 0 ? -money_minor : money_minor) + position.swap_minor - exit_minor
}

/**
 * **The stop that would secure the profit lock's level, per open position** (Addendum §6) — each worked with the
 * other positions' stops as they are now, so any one of them moved to its price is enough on its own. The nearest
 * price to the entry that does it, never one short. Null for every position when the lock has no level or what the
 * stops secure is not known: a stop is not proposed across a figure that is missing.
 */
export function lockStops(facts: GuardFacts, budget: DayBudget): ReadonlyMap<string, number> | null {
  if (budget.lock === null || budget.secured.state === 'unknown' || facts.today === null) return null
  const openings = [...facts.today.openingsBefore, ...facts.today.deals]
  const stops = new Map<string, number>()
  for (const position of facts.positions) {
    const instrument = instrumentOf(position, facts.instruments)
    const exit_minor = exitCostMinor(position, openings)
    const leg = legOf(position, facts, openings)
    if (instrument === null || exit_minor === null || typeof leg === 'string') return null
    const needed_minor = budget.lock.level_minor - (budget.secured.secured_minor - leg.at_stop_minor)

    // One unit of price for this volume, as money; the first guess is exact but for the money's own rounding.
    const per_unit = position.volume_lots_hundredths * instrument.value_per_unit_minor
    let distance = Math.ceil(((needed_minor - position.swap_minor + exit_minor) * instrument.price_scale * 100) / per_unit)
    while (atDistanceMinor(position, instrument, distance, exit_minor) < needed_minor) distance += 1
    while (atDistanceMinor(position, instrument, distance - 1, exit_minor) >= needed_minor) distance -= 1
    stops.set(position.ticket, position.direction === 'LONG' ? position.entry_scaled + distance : position.entry_scaled - distance)
  }
  return stops
}

/** R = B − WC. Null when there is no budget, or the risk used is unknown. */
export function roomMinor(budget: DayBudget): number | null {
  return budget.budget_minor === null || budget.used.state === 'unknown' ? null : budget.budget_minor - budget.used.used_minor
}
