import { riskBudgetMinor } from '../risk.ts'
import type { PropBasis } from '../schemas/guard-settings.ts'
import type { DayBudget, UnknownReason } from './budget.ts'
import type { DayFigures } from './day-figures.ts'
import type { GuardFacts } from './facts.ts'

/**
 * **The prop firm's two limits — every figure R27, R28, the strip's line and the sizing cap read, and nothing else
 * computes them** (PROP-1, D-645). Pure, integer minor units.
 *
 *   basis           = the balance at broker-day start (`balance_sod`, the default), or the equity on this very tick
 *                     (`equity_now`) — MetaTrader's own figure, read with the positions, never kept from an older tick
 *   open risk       = `budget.ts`'s Σ live_risk(p): entry → current stop, plus what closing p will cost
 *   floating loss   = max(0, −(equity − balance)) — open swap in, the commission of closing out; a profit is 0
 *   limit           = limit % × basis, as the daily budget's own percentage is worked (`riskBudgetMinor`)
 *
 * **Never halved by R8** (owner's answer, 2026-10-20): they are the firm's figures, not his.
 *
 * **Nothing is guessed**: a position with no stop, an unpriced symbol, an opening deal not in the read — each makes the
 * open risk `unknown` with its reason (Addendum B §4), never a smaller number.
 */
export type PropLevel = 'ok' | 'warn' | 'breach'

export type OpenRisk =
  | { readonly state: 'known'; readonly open_risk_minor: number }
  | { readonly state: 'unknown'; readonly reason: UnknownReason }

export interface PropFigures {
  readonly basis: PropBasis
  readonly basis_minor: number
  /** Null when the limit is off. */
  readonly open_risk: { readonly limit_bp: number; readonly limit_minor: number; readonly used: OpenRisk } | null
  /** Null when the limit is off. */
  readonly floating: { readonly limit_bp: number; readonly limit_minor: number; readonly loss_minor: number } | null
  /** Equity − balance, signed: what the strip prints. */
  readonly floating_minor: number
}

/** Null when today's deals or the history were not read: the open risk is the budget's, and the budget is then unknown. */
export function propFigures(facts: GuardFacts, figures: DayFigures | null, budget: DayBudget | null): PropFigures | null {
  if (figures === null || budget === null) return null
  const { prop_open_risk_max_bp: riskBp, prop_floating_loss_max_bp: floatingBp, prop_basis: basis } = facts.settings
  const basis_minor = basis === 'equity_now' ? facts.account.equity_minor : figures.balance_at_day_start_minor
  return {
    basis,
    basis_minor,
    open_risk: riskBp === null ? null : {
      limit_bp: riskBp,
      limit_minor: riskBudgetMinor(riskBp, basis_minor),
      used: budget.used.state === 'known' ? { state: 'known', open_risk_minor: budget.used.open_risk_minor } : budget.used,
    },
    floating: floatingBp === null ? null : {
      limit_bp: floatingBp, limit_minor: riskBudgetMinor(floatingBp, basis_minor), loss_minor: Math.max(0, -figures.floating_minor),
    },
    floating_minor: figures.floating_minor,
  }
}

/** Where a level is reached, in percent of the limit — and where a level is left again on the way down (D-647). */
export const WARN_PCT = 80
export const BREACH_PCT = 100
/** Out of a breach only below 95 %, back to normal only below 75 %: a floating loss near a line does not chatter. */
export const BREACH_HOLD_PCT = 95
export const WARN_HOLD_PCT = 75

/**
 * **The level a figure stands at, given the level it stood at** — the hysteresis of D-647, in integers: `figure × 100 ≥
 * limit × pct`, so 79.9 % is not 80 % and nothing is rounded. A figure of zero is always normal, whatever the limit.
 */
export function propLevel(figureMinor: number, limitMinor: number, previous: PropLevel): PropLevel {
  if (figureMinor <= 0) return 'ok'
  const reaches = (pct: number): boolean => figureMinor * 100 >= limitMinor * pct
  if (reaches(BREACH_PCT) || (previous === 'breach' && reaches(BREACH_HOLD_PCT))) return 'breach'
  if (reaches(WARN_PCT) || (previous !== 'ok' && reaches(WARN_HOLD_PCT))) return 'warn'
  return 'ok'
}

/** What is left under the open-risk limit; null when the limit is off or the open risk is unknown. Never below zero. */
export function openRiskRoomMinor(prop: PropFigures | null): number | null {
  if (prop === null || prop.open_risk === null || prop.open_risk.used.state === 'unknown') return null
  return Math.max(0, prop.open_risk.limit_minor - prop.open_risk.used.open_risk_minor)
}

/**
 * **An amount as tenths of a percent of the basis, rounded up** — the strip's «1.2 %». A risk figure is not rounded in
 * his favour. Null when the basis is not a positive amount: there is no percentage of nothing.
 */
export function tenthsOfPercentUp(amountMinor: number, basisMinor: number): number | null {
  if (basisMinor <= 0) return null
  return Math.ceil((amountMinor * 1000) / basisMinor)
}

/** The floating P/L as tenths of a percent of the basis, signed: a loss rounded up in size, a profit rounded down. */
export function floatingTenths(floatingMinor: number, basisMinor: number): number | null {
  const loss = tenthsOfPercentUp(Math.abs(floatingMinor), basisMinor)
  if (loss === null) return null
  return floatingMinor < 0 ? -loss : Math.floor((floatingMinor * 1000) / basisMinor)
}

/** Tenths of a percent as text with one decimal, its sign left to the caller: 12 → "1.2", 4 → "0.4". */
export function tenthsText(tenths: number): string {
  const size = Math.abs(tenths)
  return `${String(Math.floor(size / 10))}.${String(size % 10)}`
}

/** A limit in basis points as he typed it, no trailing zeros: 200 → "2", 150 → "1.5", 125 → "1.25". */
export function bpText(bp: number): string {
  const cents = bp % 100
  if (cents === 0) return String(Math.floor(bp / 100))
  return `${String(Math.floor(bp / 100))}.${String(cents).padStart(2, '0').replace(/0$/, '')}`
}
