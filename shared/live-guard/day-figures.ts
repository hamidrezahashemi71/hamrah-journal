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
 * **A basis is never 0 by absence** (TERM-1 item 00, D-829). On an account first funded today the funding deposit is
 * one of today's balance rows, so the derivation gives 0 — the account had no money at the midnight. Its day is judged
 * from its opening balance instead, until the first rollover makes the derivation positive by itself; the funding is
 * then not "a deposit today", so `deposits_minor` is what was paid in beyond it.
 *
 * Commission and swap are inside both halves: a closed deal's are in `realized`, an open position's entry commission
 * was charged to the balance by its opening deal (so it is in `realized` too), and its running swap is in the equity.
 */
export interface DayFigures {
  readonly realized_minor: number
  readonly deposits_minor: number
  readonly balance_at_day_start_minor: number
  /** `day-start` — derived as above; `opening` — the account was first funded today, and this is its opening balance. */
  readonly basis: 'day-start' | 'opening'
  readonly floating_minor: number
  readonly day_pnl_minor: number
  /** Today's deals that opened a position, and those that closed one, oldest first. */
  readonly openings: readonly Deal[]
  readonly closings: readonly Deal[]
}

export type DayBasis =
  | { readonly from: 'day-start' | 'opening'; readonly minor: number }
  | { readonly from: 'unknown' }

/** His last line (2026-11-17, D-1007): a day start below this share of the account's initial balance is not believed. */
export const DAY_START_FLOOR_PCT = 10

/**
 * **The balance the day is judged from** (D-404, D-829, D-1007) — null when today's deals were not read.
 *
 *   derived = balance now − today's realized − today's deposits          > 0 → `day-start`
 *   = 0 on an account first funded today (today has balance rows, the read nothing older) → `opening`:
 *       MetaTrader's own deposits up to the day's first deal, and his account's initial balance — the one that is
 *       there, or both when they agree
 *   anything else → `unknown`: below 0 is a row not read; an old account cannot have started the day with nothing;
 *       his figure and MetaTrader's disagreeing is not settled by preferring one (`data-integrity-reviewer`)
 *
 * **On a first-funded day the derivation must be exactly 0** (HOTFIX-BASIS-1). A residue either way means the read does
 * not answer for the balance — a close in one and not yet in the other — so its realized is wrong by the same amount,
 * and neither the residue nor the opening is a start to judge it from: `unknown`, until a read agrees (`read-agrees.ts`).
 * On 2026-11-16 a +4.92 residue was taken as the start, and R1's limit came out at 0.15.
 *
 * **And a start below `DAY_START_FLOOR_PCT` of his initial balance is `unknown`** — never a base for a limit, whatever
 * produced it. No bound when the account names no initial balance.
 */
export function dayBasis(facts: GuardFacts): DayBasis | null {
  const today = facts.today
  if (today === null) return null
  const realized_minor = today.deals.reduce((sum, deal) => sum + dealMoneyMinor(deal), 0)
  const deposits_minor = today.balanceDeals.reduce((sum, row) => sum + row.amount_minor, 0)
  const derived = facts.account.balance_minor - realized_minor - deposits_minor
  const firstFunded = !today.anythingBefore && today.balanceDeals.length > 0
  if (derived > 0) return firstFunded || belowFloor(derived, facts.initialBalanceMinor) ? { from: 'unknown' } : { from: 'day-start', minor: derived }
  if (derived < 0 || today.anythingBefore || today.balanceDeals.length === 0) return { from: 'unknown' }
  const firstDeal = Math.min(...today.deals.map((deal) => deal.broker_time_unix))
  const funded = today.balanceDeals.filter((row) => row.broker_time_unix <= firstDeal).reduce((sum, row) => sum + row.amount_minor, 0)
  const initial = facts.initialBalanceMinor
  if (funded > 0 && initial > 0 && funded !== initial) return { from: 'unknown' }
  const opening = funded > 0 ? funded : initial
  // Never below the floor: it is the funding that equals his initial balance, or that balance itself.
  return opening > 0 ? { from: 'opening', minor: opening } : { from: 'unknown' }
}

/** Below a tenth of the initial balance, in whole minor units — no bound when there is no initial balance. */
function belowFloor(start_minor: number, initial_minor: number): boolean {
  return initial_minor > 0 && start_minor * 100 < initial_minor * DAY_START_FLOOR_PCT
}

/** Everything a deal moved the balance by. */
export function dealMoneyMinor(deal: Deal): number {
  return deal.profit_minor + deal.commission_minor + deal.swap_minor + deal.fee_minor
}

/**
 * Null when today's deals were not read, or when the day has no basis (`dayBasis`): nothing is guessed from the
 * balance alone, and a limit is never a percentage of 0.
 */
export function dayFigures(facts: GuardFacts): DayFigures | null {
  const basis = dayBasis(facts)
  if (facts.today === null || basis === null || basis.from === 'unknown') return null
  const realized_minor = facts.today.deals.reduce((sum, deal) => sum + dealMoneyMinor(deal), 0)
  const floating_minor = facts.account.equity_minor - facts.account.balance_minor
  return {
    realized_minor,
    deposits_minor: facts.account.balance_minor - realized_minor - basis.minor,
    balance_at_day_start_minor: basis.minor,
    basis: basis.from,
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
