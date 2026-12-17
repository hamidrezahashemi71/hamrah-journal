import { perTradeRiskMinor } from '../live-guard/budget.ts'
import { commissionForMinor, referenceCommissions, type CommissionReference } from '../live-guard/pyramid-sizing.ts'
import { symbolRiskBp } from '../live-guard/symbol-frame.ts'
import { riskForVolumeMinor } from '../risk.ts'
import type { Deal } from '../schemas/deal.ts'
import type { Judged } from './day-gates.ts'
import type { GateReason } from './gate-reason.ts'

/**
 * **S3 — the plan's risk against the per-trade limits** (HAMRAH_PLAN_EXECUTOR_SPEC §4.1, amended by RISK-FRAME-1, D-1207;
 * the plan's §2.3). Pure; moved here with `planRiskMinor` from `send-gates.ts`, which re-exports both, when the symbol's
 * clause would have taken that file past the 250-line rule.
 *
 * What a plan risks is measured two ways, and each clause reads its own:
 * - **to the stop** — the distance alone, as his percentages, the protocol's, R4's and the EA's are: the **symbol's clause**,
 *   judged only where he typed the symbol a per-trade figure (`risk-above-symbol`), against the smaller of it and the
 *   account's (`perTradeRiskMinor`);
 * - **with its exit cost** — the distance and two commission sides, the sizing panel's rule: the **account's clause**,
 *   today's S3 unchanged (`risk-ok` / `risk-above` / `risk-unset`).
 *
 * A framed symbol's ✓ names both figures (`risk-ok-symbol`), so the dialog never shows two "risk" numbers without saying
 * which is which. The send's own figure — the ledger's, E-6's — stays the one with its exit cost.
 */

/** What S3 needs of the send's facts: the plan's figures, the guard's last judging with its deals, the instance's commission. */
export interface RiskGateFacts {
  readonly plan: {
    readonly symbol: string | null
    readonly entry_price_scaled: number | null
    readonly stop_price_scaled: number | null
    readonly volume_lots_hundredths: number | null
  }
  readonly judged: (Judged & { readonly deals: readonly Deal[] }) | null
  readonly commissionFallback?: CommissionReference | null
}

/** A plan's risk, both ways. */
export interface PlanRisk {
  /** Entry to stop at its size — what a per-trade percentage measures. */
  readonly distance_minor: number
  /** The same, with what opening and closing it will cost (two commission sides). */
  readonly full_minor: number
}

/** The plan's risk both ways; null when unknown (no judging, a figure missing, no commission to size from). */
export function planRisk(facts: RiskGateFacts): PlanRisk | null | 'unpriced' {
  const { plan, judged } = facts
  if (judged === null || plan.symbol === null || plan.entry_price_scaled === null || plan.stop_price_scaled === null || plan.volume_lots_hundredths === null) return null
  const instrument = judged.facts.instruments.get(plan.symbol)
  if (instrument === undefined) return 'unpriced'
  // The sizing panel's own reference: the newest opening deal of the symbol (`referenceCommissions`, owner's ruling 2026-10-11).
  const reference = referenceCommissions(judged.deals)[plan.symbol] ?? facts.commissionFallback ?? undefined
  if (reference === undefined) return null
  const lots = plan.volume_lots_hundredths
  const distance_minor = riskForVolumeMinor({ instrument, entryScaled: plan.entry_price_scaled, stopScaled: plan.stop_price_scaled, volumeLotsHundredths: lots })
  return { distance_minor, full_minor: distance_minor + 2 * commissionForMinor(reference, lots) }
}

/** The plan's risk in minor units with its exit cost — the sizing panel's rule (two commission sides); null when unknown. */
export function planRiskMinor(facts: RiskGateFacts): number | null | 'unpriced' {
  const risk = planRisk(facts)
  return risk === null || risk === 'unpriced' ? risk : risk.full_minor
}

/** S3's row, without its gate's name: `send-gates.ts` makes it the row. */
export function s3Verdict(facts: RiskGateFacts, risk: PlanRisk | null | 'unpriced'): { readonly pass: boolean; readonly reason: GateReason } {
  const said = (pass: boolean, reason: GateReason) => ({ pass, reason })
  if (facts.judged === null) return said(false, { key: 'no-facts' })
  if (risk === 'unpriced') return said(false, { key: 'unpriced' })
  if (risk === null) return said(false, { key: 'exit-cost-unknown' })
  const { facts: guard, evaluation } = facts.judged
  const symbol = facts.plan.symbol
  const own = symbolRiskBp(guard.instruments, symbol)

  // No figure of the symbol's own: the account's clause alone, as S3 always was.
  if (own === null || symbol === null) {
    if (guard.limits.risk_pct_max_bp === null) return said(true, { key: 'risk-unset', risk_minor: risk.full_minor })
    if (evaluation.figures === null) return said(false, { key: 'no-facts' })
    const cap = perTradeRiskMinor(guard, evaluation.figures, evaluation.drawdown, null)
    if (cap === null) return said(false, { key: 'no-facts' })
    const within = risk.full_minor <= cap
    return said(within, { key: within ? 'risk-ok' : 'risk-above', risk_minor: risk.full_minor, cap_minor: cap })
  }

  if (evaluation.figures === null) return said(false, { key: 'no-facts' })
  const symbolCap = perTradeRiskMinor(guard, evaluation.figures, evaluation.drawdown, symbol)
  if (symbolCap === null) return said(false, { key: 'no-facts' })
  if (risk.distance_minor > symbolCap) return said(false, { key: 'risk-above-symbol', symbol, distance_minor: risk.distance_minor, cap_minor: symbolCap })
  const accountCap = perTradeRiskMinor(guard, evaluation.figures, evaluation.drawdown, null)
  if (accountCap !== null && risk.full_minor > accountCap) return said(false, { key: 'risk-above', risk_minor: risk.full_minor, cap_minor: accountCap })
  return said(true, { key: 'risk-ok-symbol', symbol, distance_minor: risk.distance_minor, symbol_cap_minor: symbolCap, risk_minor: risk.full_minor, cap_minor: accountCap })
}
