import { riskBudgetMinor } from '../risk.ts'
import { sideOfDeal } from '../schemas/deal.ts'
import type { DailyDdBasis, TotalDdMode } from '../schemas/guard-settings.ts'
import type { DayFigures, Drawdown } from './day-figures.ts'
import type { Fired, GuardFacts } from './facts.ts'

/**
 * **The prop firm's own two ceilings — every figure R30, R31, the strip's line and the sizing cap read, and nothing
 * else computes them** (PROP-2, D-673). Pure, integer minor units. They are the firm's figures, so never halved by R8
 * (D-644); his own budget and halving stay the rules that fire first.
 *
 *   daily (R30)   used = start basis − (equity now − today's deposits)    of the start basis
 *   total (R31)   used = base − equity now              base: the initial balance (static) or R8's peak (trailing)
 *
 * A deposit or a withdrawal of today's is not a drawdown, nor a gain (D-340): the day's figure leaves it out, as the
 * day's start balance does. The total's static base is the firm's initial balance and moves with nothing — a payout
 * on a funded account would count against it, and is his to see (D-675).
 *   limit         = limit % × basis, as the daily budget's own percentage is worked (`riskBudgetMinor`)
 *
 * **The day's start basis** is the firm's equity at broker midnight — assumed to be when it resets (D-674, to verify on
 * the first live day) — or, by his choice, the balance at broker-day start. No equity is ever stored (rule 2), so the
 * equity at midnight is known in two ways only (owner's answer, 2026-10-21):
 *
 *   - **flat across midnight**: nothing was open then, so the equity was the day's start balance — exactly;
 *   - **a position carried over**: the equity of the guard's first read of the broker day, taken only if that read is
 *     at most `FIRST_READ_SECONDS` after midnight, and frozen in R30's own row (`subject 'basis'`) so it never drifts.
 *
 * Otherwise it is `unknown` with its reason — never the balance passed off as the equity.
 */
export type ChallengeLevel = 'ok' | 'l2' | 'l3' | 'breach'

/** How long after broker midnight a first read still counts as the equity at midnight (owner's answer, 2026-10-21). */
export const FIRST_READ_SECONDS = 60

/** R30's own row that freezes the day's start equity, read back from `fired` on every later tick. */
export const BASIS_SUBJECT = 'basis'

export type DailyBasis =
  /** `balance`: the day's start balance, by his choice or because he was flat. `first-read`: frozen from the first read. */
  | { readonly state: 'known'; readonly basis_minor: number; readonly from: 'balance' | 'first-read' }
  | { readonly state: 'unknown'; readonly reason: 'carried-over' }

export interface Ceiling {
  readonly limit_bp: number
  /** What the limit is a percentage of. */
  readonly base_minor: number
  readonly limit_minor: number
  /** How far the equity is below the base; never below zero. */
  readonly used_minor: number
  /**
   * What is left under the limit if every open position stops out (`ceilingRoomMinor`) — the sizing cap (D-678). Null
   * while the open risk is unknown: no cap is guessed.
   */
  readonly room_minor: number | null
}

export interface DailyCeiling {
  readonly limit_bp: number
  readonly setting: DailyDdBasis
  readonly basis: DailyBasis
  /** Null while the basis is unknown. */
  readonly ceiling: Ceiling | null
  /** A first read taken on this tick, for R30 to freeze. Null otherwise. */
  readonly freeze: number | null
}

export interface TotalCeiling extends Ceiling {
  readonly mode: TotalDdMode
}

export interface PropDrawdown {
  /** Null when R30 is off. */
  readonly daily: DailyCeiling | null
  /** Null when R31 is off. */
  readonly total: TotalCeiling | null
}

/**
 * A ceiling of `base`, judged at `equity`, with `balance` what a full stop-out starts from. `riskBudgetMinor` rounds half
 * up: a limit may stand half a cent above the exact percentage — immaterial, and stated.
 */
function ceilingOf(limitBp: number, baseMinor: number, at: { equity: number; balance: number; openRisk: number | null }): Ceiling {
  const limit_minor = riskBudgetMinor(limitBp, baseMinor)
  const ceiling = { limit_bp: limitBp, base_minor: baseMinor, limit_minor, used_minor: Math.max(0, baseMinor - at.equity) }
  return { ...ceiling, room_minor: ceilingRoomMinor(ceiling, at.balance, at.openRisk) }
}

/**
 * **Whether anything was open at broker midnight**: a position open now that was opened before it, or a deal of today's
 * that closed a position no deal of today's opened. A reversal counts as a close. Read off MetaTrader's own deals.
 */
export function carriedOver(facts: GuardFacts): boolean {
  if (facts.positions.some((position) => position.opened_broker_time_unix < facts.dayStartUnix)) return true
  const deals = facts.today?.deals ?? []
  const openedToday = new Set(deals.filter((deal) => deal.entry === 'IN').map((deal) => deal.position_id))
  return deals.some((deal) => (sideOfDeal(deal.entry) === 'closing' || deal.entry === 'INOUT') && !openedToday.has(deal.position_id))
}

/** The equity R30 froze earlier today, if it did. */
function frozenBasis(fired: readonly Fired[]): number | null {
  const row = fired.find((one) => one.rule === 'R30' && one.subject === BASIS_SUBJECT)
  const value = row?.measured?.basis_minor
  return typeof value === 'number' ? value : null
}

function dailyBasis(facts: GuardFacts, figures: DayFigures, fired: readonly Fired[]): { basis: DailyBasis; freeze: number | null } {
  const balance: DailyBasis = { state: 'known', basis_minor: figures.balance_at_day_start_minor, from: 'balance' }
  if (facts.settings.prop_daily_dd_basis === 'balance_sod') return { basis: balance, freeze: null }
  const frozen = frozenBasis(fired)
  if (frozen !== null) return { basis: { state: 'known', basis_minor: frozen, from: 'first-read' }, freeze: null }
  if (!carriedOver(facts)) return { basis: balance, freeze: null }
  if (facts.brokerNowUnix - facts.dayStartUnix <= FIRST_READ_SECONDS) {
    const equity = facts.account.equity_minor
    return { basis: { state: 'known', basis_minor: equity, from: 'first-read' }, freeze: equity }
  }
  return { basis: { state: 'unknown', reason: 'carried-over' }, freeze: null }
}

/**
 * With today's deals unread, the day's start balance is unknown and no daily figure is guessed — R30 is `unavailable` —
 * but a static total needs neither the deals nor the history, so it is still judged (`data-integrity-reviewer`, MINOR);
 * a trailing one has no peak, and is not. `openRiskMinor` is the budget's open risk to the stops (`budget.ts`), null
 * while unknown — what the sizing room is worked from.
 */
export function propDrawdown(
  facts: GuardFacts, figures: DayFigures | null, drawdown: Drawdown | null, fired: readonly Fired[], openRiskMinor: number | null = null,
): PropDrawdown | null {
  const { prop_daily_dd_max_bp: dailyBp, prop_total_dd_max_bp: totalBp, prop_total_dd_mode: mode } = facts.settings
  if (dailyBp === null && totalBp === null) return { daily: null, total: null }
  const { equity_minor: equity, balance_minor: balance } = facts.account
  if (figures === null) {
    return { daily: null, total: totalBp === null ? null : totalCeiling(totalBp, mode, facts.initialBalanceMinor, drawdown, { equity, balance, openRisk: null }) }
  }

  let daily: DailyCeiling | null = null
  if (dailyBp !== null) {
    const { basis, freeze } = dailyBasis(facts, figures, fired)
    const today = { equity: equity - figures.deposits_minor, balance: balance - figures.deposits_minor, openRisk: openRiskMinor }
    const ceiling = basis.state === 'known' ? ceilingOf(dailyBp, basis.basis_minor, today) : null
    daily = { limit_bp: dailyBp, setting: facts.settings.prop_daily_dd_basis, basis, freeze, ceiling }
  }
  return { daily, total: totalBp === null ? null : totalCeiling(totalBp, mode, facts.initialBalanceMinor, drawdown, { equity, balance, openRisk: openRiskMinor }) }
}

/**
 * Null — and R31 `unavailable`, said on screen — when its base is not there: trailing with the history unread, or an
 * initial balance that is no positive amount, whose limit would be nothing and its level silent forever.
 */
function totalCeiling(limitBp: number, mode: TotalDdMode, initialMinor: number, drawdown: Drawdown | null, at: Parameters<typeof ceilingOf>[2]): TotalCeiling | null {
  const base = mode === 'trailing' ? drawdown?.peak_balance_minor ?? null : initialMinor
  return base === null || base <= 0 ? null : { mode, ...ceilingOf(limitBp, base, at) }
}

/** Where each level is reached, in percent of the limit (the owner's brief, 2026-10-21) — and where it is left again. */
export const L2_PCT = 60
export const L3_PCT = 80
export const BREACH_PCT = 100
/** Five points of hysteresis under each, as D-647's: a floating loss near a line does not chatter. */
const HOLD_POINTS = 5

const RANK: Readonly<Record<ChallengeLevel, number>> = { ok: 0, l2: 1, l3: 2, breach: 3 }

/**
 * **The level a ceiling stands at, given the level it stood at** — integers only: `used × 100 ≥ limit × pct`, so
 * 59.9 % is not 60 % and nothing is rounded. A figure of zero is always normal, whatever the limit.
 */
export function challengeLevel(usedMinor: number, limitMinor: number, previous: ChallengeLevel): ChallengeLevel {
  if (usedMinor <= 0) return 'ok'
  const reaches = (pct: number): boolean => usedMinor * 100 >= limitMinor * pct
  const held = (level: ChallengeLevel, pct: number): boolean => reaches(pct) || (RANK[previous] >= RANK[level] && reaches(pct - HOLD_POINTS))
  if (held('breach', BREACH_PCT)) return 'breach'
  if (held('l3', L3_PCT)) return 'l3'
  if (held('l2', L2_PCT)) return 'l2'
  return 'ok'
}

/**
 * **What is left under a ceiling if every open position stops out** — the sizing cap (D-678). `openRiskMinor` is the
 * budget's Σ entry → stop plus the cost of closing, so `balance − open risk` is the equity once all of them have:
 *
 *   room = limit − (base − (balance − open risk))        never below zero
 *
 * Null when the ceiling is off or its basis unknown, or the open risk is: no cap is guessed (PROP-1's rule, D-649).
 */
export function ceilingRoomMinor(ceiling: Omit<Ceiling, 'room_minor'> | null, balanceMinor: number, openRiskMinor: number | null): number | null {
  if (ceiling === null || openRiskMinor === null) return null
  return Math.max(0, ceiling.limit_minor - (ceiling.base_minor - (balanceMinor - openRiskMinor)))
}
