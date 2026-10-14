import { pnlEffectMinor } from '../../shared/card-kinds/balance.ts'
import { riskPctBpOf } from '../../shared/risk.ts'
import type { DayLossInput } from './balance.ts'

/**
 * **The month header's two performance figures** (HEADER-1, D-558; owner's request 2026-10-14): the change since the
 * balance he started from, and how far the account stands below its highest end-of-day.
 *
 *   pnl(d)          = Σ P/L of the cards filed under day d or earlier         (`pnlEffectMinor` — never a deposit, D-340)
 *   change          = pnl(now)                     change %   = change / initial
 *   peak            = max(0 on opened_on, pnl at the end of every day)
 *   drawdown        = peak − pnl(now)              drawdown % = drawdown / (initial + peak)
 *
 * **P/L only**: a deposit or a withdrawal is neither a gain nor a fall from the high, so it moves neither figure —
 * the same rule the reconciliation and the day's loss already follow. **Journal only** (owner's answer): the last
 * point is the balance the tile shows, so a new high reads 0 and nothing changes when MetaTrader comes or goes.
 *
 * Two scalars, derived on every read and stored nowhere (rule 2). Not a curve: SPEC §2 keeps equity curves and
 * cross-trade statistics out; this exception is the owner's, and it ends at these two numbers.
 *
 * Pure: no SQL, no clock — `openedOn` names the start point's day.
 */
export interface AccountPerformance {
  readonly change_minor: number
  /** Null when the initial balance is zero: there is nothing to divide by, and zero would be a false figure. */
  readonly change_bp: number | null
  readonly drawdown_minor: number
  readonly drawdown_bp: number | null
  /** The first day the peak was reached — `openedOn` while the account has never stood above its start. */
  readonly peak_day: string
}

/** A percentage in basis points, rounded half away from zero, so a loss and a gain of one size read alike. */
function bpOf(minor: number, baseMinor: number): number | null {
  if (baseMinor <= 0) return null
  return Math.sign(minor) * riskPctBpOf(Math.abs(minor), baseMinor)
}

export function accountPerformance(initialMinor: number, cards: readonly DayLossInput[], openedOn: string): AccountPerformance {
  const byDay = new Map<string, number>()
  for (const card of cards) {
    const minor = pnlEffectMinor(card)
    if (minor !== null) byDay.set(card.day, (byDay.get(card.day) ?? 0) + minor)
  }

  // `YYYY-MM-DD` sorts in calendar order as a string; the schema holds every `day` to that shape.
  let pnl = 0
  let peak = 0
  let peakDay = openedOn
  for (const day of [...byDay.keys()].sort()) {
    pnl += byDay.get(day) ?? 0
    if (pnl > peak) {
      peak = pnl
      peakDay = day
    }
  }

  const drawdown = peak - pnl
  return {
    change_minor: pnl,
    change_bp: bpOf(pnl, initialMinor),
    drawdown_minor: drawdown,
    drawdown_bp: bpOf(drawdown, initialMinor + peak),
    peak_day: peakDay,
  }
}
