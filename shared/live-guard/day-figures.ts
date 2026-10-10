import { riskBudgetMinor } from '../risk.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'
import type { ClosedHistory, GuardFacts } from './facts.ts'

/**
 * **The broker day's figures, from MetaTrader's own numbers** (5L-A, D-388). Pure.
 *
 *   realized   = Σ over today's deals of profit + commission + swap + fee
 *   deposits   = Σ over today's balance rows (a deposit positive, a withdrawal negative)
 *   balance at day start = balance now − realized − deposits
 *   floating   = equity − balance
 *   day P/L    = realized + floating          — a deposit is never profit (D-340)
 *
 * Commission and swap are inside both halves: a closed deal's are in `realized`, an open position's entry commission
 * was charged to the balance by its opening deal (so it is in `realized` too), and its running swap is in the equity.
 */
export interface DayFigures {
  readonly realized_minor: number
  readonly deposits_minor: number
  readonly balance_at_day_start_minor: number
  readonly floating_minor: number
  readonly day_pnl_minor: number
  /** Today's deals that opened a position, and those that closed one, oldest first. */
  readonly openings: readonly Deal[]
  readonly closings: readonly Deal[]
}

/** Everything a deal moved the balance by. */
export function dealMoneyMinor(deal: Deal): number {
  return deal.profit_minor + deal.commission_minor + deal.swap_minor + deal.fee_minor
}

/** Null when today's deals were not read: nothing is guessed from the balance alone. */
export function dayFigures(facts: GuardFacts): DayFigures | null {
  if (facts.today === null) return null
  const realized_minor = facts.today.deals.reduce((sum, deal) => sum + dealMoneyMinor(deal), 0)
  const deposits_minor = facts.today.balanceDeals.reduce((sum, row) => sum + row.amount_minor, 0)
  const floating_minor = facts.account.equity_minor - facts.account.balance_minor
  return {
    realized_minor,
    deposits_minor,
    balance_at_day_start_minor: facts.account.balance_minor - realized_minor - deposits_minor,
    floating_minor,
    day_pnl_minor: realized_minor + floating_minor,
    openings: facts.today.deals.filter((deal) => sideOfDeal(deal.entry) === 'opening'),
    closings: facts.today.deals.filter((deal) => sideOfDeal(deal.entry) === 'closing'),
  }
}

/**
 * **The closed P/L of a run of deals: its total, and the highest it ever stood** — the "closed-balance peak" R8
 * measures a drawdown from (owner's ruling, 2026-10-10). Deposits are not deals here, so they are never a new high.
 * `from` continues an earlier run, which is how today's deals extend the history's.
 */
export function closedHistory(deals: readonly Deal[], from: ClosedHistory = { pnl_minor: 0, peak_pnl_minor: 0 }): ClosedHistory {
  let pnl_minor = from.pnl_minor
  let peak_pnl_minor = from.peak_pnl_minor
  for (const deal of deals) {
    pnl_minor += dealMoneyMinor(deal)
    if (pnl_minor > peak_pnl_minor) peak_pnl_minor = pnl_minor
  }
  return { pnl_minor, peak_pnl_minor }
}

export interface Drawdown {
  /** The balance the account stood at on its closed-balance peak, as today's deposits leave it. */
  readonly peak_balance_minor: number
  /** The peak less the equity now; never below zero. */
  readonly drawdown_minor: number
  /** R8's verdict: the drawdown has reached the account's limit. False when the rule is off. */
  readonly active: boolean
}

/**
 * **How far the equity is below the account's closed-balance peak.** Null unless both the history and today's deals
 * were read.
 *
 *   closed P/L now   = history + today's realized
 *   peak             = the highest the closed P/L ever stood, today included
 *   peak balance     = (balance − closed P/L now) + peak        — what he paid in, plus the peak
 *   drawdown         = peak balance − equity
 */
export function drawdownOf(facts: GuardFacts, figures: DayFigures | null): Drawdown | null {
  if (facts.history === null || facts.today === null || figures === null) return null
  const closed = closedHistory(facts.today.deals, facts.history)
  const peak_balance_minor = facts.account.balance_minor - closed.pnl_minor + closed.peak_pnl_minor
  const drawdown_minor = Math.max(0, peak_balance_minor - facts.account.equity_minor)
  const limitBp = facts.settings.drawdown_max_bp
  const active = limitBp !== null && peak_balance_minor > 0 && drawdown_minor > 0 && drawdown_minor >= riskBudgetMinor(limitBp, peak_balance_minor)
  return { peak_balance_minor, drawdown_minor, active }
}
