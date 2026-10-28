import { describe, expect, it } from 'vitest'

import { DEFAULT_GUARD_SETTINGS, type GuardSettings } from '../schemas/guard-settings.ts'
import { fullPyramidBp, openFindings, ruleFindings, type RulesOfAccount } from './consistency.ts'

/**
 * **«سازگاری قوانین»** (SURVIVE-1 §4, D-782) — one fixture per finding, and his own account clean.
 *
 * FENEFX_96440 is FeneFx-96440-10K as his journal holds it (read 2026-10-28, read-only) with what he enters after 0046:
 * risk 0.73 %, own daily loss 2 %, budget 2 %, two adds, open risk 2 %, floating 2 %, day end 23:55; and daily 5 /
 * total 12 STATIC / target 10 / min days 5 / R32 11 R × 1.5 / no second chance — the owner's own values (2026-10-28).
 * His ruling: on this account the check must come out clean, or the finding is wrong.
 *
 * Red-proofs, each against this file alone: (b) judged with > instead of ≥; (c) with the unrounded 72.73 (his account
 * flagged); (d) as `risk × (1 + adds)` (his account flagged, 219 > 200); (a) on a DEMO account; (f) counted as an
 * inconsistency — each turned a case below red.
 */
const HIS: RulesOfAccount = { account_type: 'PROP', risk_pct_max_bp: 73, daily_loss_max_bp: 200 }
const FENEFX_96440: GuardSettings = {
  ...DEFAULT_GUARD_SETTINGS,
  budget_bp: 200, max_adds: 2, rollover_minute: 1_435, drawdown_max_bp: 300,
  prop_open_risk_max_bp: 200, prop_floating_loss_max_bp: 200, prop_basis: 'balance_sod',
  prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200, prop_total_dd_mode: 'static', prop_target_bp: 1_000, prop_min_trading_days: 5,
  strategy_max_dd_r_hundredths: 1_100, survival_safety_hundredths: 150, prop_chance_again: 0,
}
const keys = (account: RulesOfAccount, settings: Partial<GuardSettings>) => ruleFindings(account, { ...FENEFX_96440, ...settings }).map((finding) => finding.key)

describe('his own account', () => {
  it('is consistent: no finding at all', () => {
    expect(ruleFindings(HIS, FENEFX_96440)).toEqual([])
  })

  it('sizes a full pyramid as the app does (D-411): 73 + 46 + 29, inside the 2 % floating limit', () => {
    expect(fullPyramidBp(73, 200, 2)).toBe(148)
    expect(fullPyramidBp(73, null, 2)).toBe(219)
    expect(fullPyramidBp(73, 200, null)).toBeNull()
  })
})

describe('each finding, alone', () => {
  it('(a) a PROP account with a prop rule not set — every empty one named, the first linked', () => {
    const [finding] = ruleFindings(HIS, { ...FENEFX_96440, prop_daily_dd_max_bp: null, prop_target_bp: null })
    expect(finding).toEqual({ key: 'a', severity: 'warn', field: 'prop_daily_dd_max_bp', ours_bp: null, theirs_bp: null, missing: ['prop_daily_dd_max_bp', 'prop_target_bp'] })
    expect(keys({ ...HIS, account_type: 'DEMO' }, { prop_daily_dd_max_bp: null, prop_target_bp: null })).toEqual([])
  })

  it('(b) his daily loss cap, or his budget, not tighter than the prop’s daily drawdown', () => {
    expect(ruleFindings({ ...HIS, daily_loss_max_bp: 500 }, FENEFX_96440)).toEqual([{ key: 'b-loss', severity: 'warn', field: 'daily_loss_max_bp', ours_bp: 500, theirs_bp: 500 }])
    expect(keys(HIS, { budget_bp: 500, max_adds: 0 })).toEqual(['b-budget'])
    expect(keys({ ...HIS, daily_loss_max_bp: 499 }, {})).toEqual([])
  })

  it('(c) a risk per trade above R32', () => {
    expect(ruleFindings({ ...HIS, risk_pct_max_bp: 74 }, FENEFX_96440)).toEqual([{ key: 'c', severity: 'warn', field: 'risk_pct_max_bp', ours_bp: 74, theirs_bp: 73 }])
    expect(keys({ ...HIS, risk_pct_max_bp: 100 }, { strategy_max_dd_r_hundredths: null })).toEqual([])
  })

  it('(d) a full pyramid past the prop’s floating limit', () => {
    expect(ruleFindings(HIS, { ...FENEFX_96440, prop_floating_loss_max_bp: 147 })).toEqual([{ key: 'd', severity: 'warn', field: 'max_adds', ours_bp: 148, theirs_bp: 147 }])
    expect(keys(HIS, { prop_floating_loss_max_bp: 148 })).toEqual([])
  })

  it('(e) a PROP account with no broker day end', () => {
    expect(keys(HIS, { rollover_minute: null })).toEqual(['e'])
  })

  it('(f) a trailing total beside his own halving — information, not an inconsistency', () => {
    const findings = ruleFindings(HIS, { ...FENEFX_96440, prop_total_dd_mode: 'trailing' })
    expect(findings).toEqual([{ key: 'f', severity: 'info', field: 'prop_total_dd_mode', ours_bp: 300, theirs_bp: 1_200 }])
    expect(openFindings(findings)).toEqual([])
  })
})
