import type { AccountType } from '../schemas/primitives.ts'
import type { GuardSettings } from '../schemas/guard-settings.ts'
import { firstLegRiskMinor, nextLegRiskMinor } from '../live-guard/pyramid-sizing.ts'
import { survivalRiskBp } from './survival-risk.ts'

/**
 * **«سازگاری قوانین» — his own rules against his prop's, from Settings alone** (SURVIVE-1 §4, owner 2026-10-27 13:54;
 * D-782). Pure: no broker read, no balance — every figure a percentage he typed, so the check is the same on every
 * screen and re-runs on every save. Warns only: nothing is blocked, nothing corrected, nothing sent.
 *
 *   a  PROP, but a prop ceiling or the challenge is not set     → R30/R31 or the tracker are silent (Toma point 1)
 *   b  his daily loss cap, or his daily budget, ≥ the prop's daily drawdown → his own limit is not the tighter one
 *   c  his risk per trade > R32's survival risk
 *   d  a full pyramid's risk > the prop's floating-loss limit (R28's figure)
 *   e  PROP with no broker day end → the overnight position and the daily basis are unknown
 *   f  a TRAILING total while his own halving (R8) measures from the closed-balance peak — information, bases differ
 *
 * **(d) is sized as the app sizes a pyramid** (D-411, `pyramid-sizing.ts`), not as `risk × (1 + adds)`, which the
 * brief's wording said: leg 1 risks min(per trade, B / 2), each add the one before × (B − r1) / B, floored, and never
 * more than the room left — so the full pyramid is r1 · (1 + q + q² …), always ≤ B. At his 0.73 % with a 2 % budget and
 * two adds: 73 + 46 + 29 = 148 bp. Worked in basis points of one balance (the percentages are all of one balance), so
 * no money is involved. With no budget set there is no q, and each add may risk the full per-trade amount.
 */
export type FindingKey = 'a' | 'b-loss' | 'b-budget' | 'c' | 'd' | 'e' | 'f'

/** Where each finding is fixed: a field of «قوانین پراپ», or of the account editor. */
export type FindingField =
  | 'prop_daily_dd_max_bp' | 'prop_total_dd_max_bp' | 'prop_target_bp' | 'prop_min_trading_days' | 'prop_total_dd_mode'
  | 'daily_loss_max_bp' | 'budget_bp' | 'risk_pct_max_bp' | 'max_adds' | 'rollover_minute'

export interface Finding {
  readonly key: FindingKey
  readonly severity: 'warn' | 'info'
  readonly field: FindingField
  /** His own figure, in basis points — null where the finding is an absence. */
  readonly ours_bp: number | null
  /** The prop's figure it is held against, in basis points — null where there is none. */
  readonly theirs_bp: number | null
  /** For (a): every prop field still empty, in the form's order. */
  readonly missing?: readonly FindingField[]
}

export interface RulesOfAccount {
  readonly account_type: AccountType
  readonly risk_pct_max_bp: number | null
  readonly daily_loss_max_bp: number | null
}

const PROP_REQUIRED = ['prop_daily_dd_max_bp', 'prop_total_dd_max_bp', 'prop_target_bp', 'prop_min_trading_days'] as const

/** The whole risk of a full pyramid, in basis points (D-411's series). Null when the adds are unbounded or no per-trade risk. */
export function fullPyramidBp(perTradeBp: number | null, budgetBp: number | null, maxAdds: number | null): number | null {
  if (perTradeBp === null || maxAdds === null) return null
  if (budgetBp === null) return perTradeBp * (1 + maxAdds)
  const r1 = firstLegRiskMinor(perTradeBp, budgetBp)
  const base = { r1_minor: r1, room0_minor: budgetBp }
  let total = r1
  let previous = r1
  for (let add = 0; add < maxAdds; add += 1) {
    previous = nextLegRiskMinor(previous, base, budgetBp - total)
    total += previous
  }
  return total
}

export function ruleFindings(account: RulesOfAccount, settings: GuardSettings): Finding[] {
  const findings: Finding[] = []
  const prop = account.account_type === 'PROP'
  const missing = PROP_REQUIRED.filter((field) => settings[field] === null)
  const [firstMissing] = missing
  if (prop && firstMissing !== undefined) findings.push({ key: 'a', severity: 'warn', field: firstMissing, ours_bp: null, theirs_bp: null, missing })

  const daily = settings.prop_daily_dd_max_bp
  if (daily !== null && account.daily_loss_max_bp !== null && account.daily_loss_max_bp >= daily) {
    findings.push({ key: 'b-loss', severity: 'warn', field: 'daily_loss_max_bp', ours_bp: account.daily_loss_max_bp, theirs_bp: daily })
  }
  if (daily !== null && settings.budget_bp !== null && settings.budget_bp >= daily) {
    findings.push({ key: 'b-budget', severity: 'warn', field: 'budget_bp', ours_bp: settings.budget_bp, theirs_bp: daily })
  }

  const survival = survivalRiskBp(settings.prop_total_dd_max_bp, settings.strategy_max_dd_r_hundredths, settings.survival_safety_hundredths)
  if (survival !== null && account.risk_pct_max_bp !== null && account.risk_pct_max_bp > survival) {
    findings.push({ key: 'c', severity: 'warn', field: 'risk_pct_max_bp', ours_bp: account.risk_pct_max_bp, theirs_bp: survival })
  }

  const floating = settings.prop_floating_loss_max_bp
  const pyramid = fullPyramidBp(account.risk_pct_max_bp, settings.budget_bp, settings.max_adds)
  if (floating !== null && pyramid !== null && pyramid > floating) {
    findings.push({ key: 'd', severity: 'warn', field: 'max_adds', ours_bp: pyramid, theirs_bp: floating })
  }

  if (prop && settings.rollover_minute === null) findings.push({ key: 'e', severity: 'warn', field: 'rollover_minute', ours_bp: null, theirs_bp: null })

  if (settings.prop_total_dd_max_bp !== null && settings.prop_total_dd_mode === 'trailing' && settings.drawdown_max_bp !== null) {
    findings.push({ key: 'f', severity: 'info', field: 'prop_total_dd_mode', ours_bp: settings.drawdown_max_bp, theirs_bp: settings.prop_total_dd_max_bp })
  }
  return findings
}

/** The findings that count as «ناسازگاری» — (f) is information, not an inconsistency. */
export const openFindings = (findings: readonly Finding[]): Finding[] => findings.filter((finding) => finding.severity === 'warn')
