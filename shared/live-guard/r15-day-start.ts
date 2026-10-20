import { riskBudgetMinor } from '../risk.ts'
import type { Measured } from '../schemas/alert-event.ts'
import { hasFired } from './facts.ts'
import { localMinuteOf, withinHours } from './r6-r7-openings.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R15 — the day's numbers, said once when the broker day starts for him** (ruling B9): the daily risk budget, the
 * profit lock's trigger and level, the risk per trade, and whether the account is in drawdown.
 *
 * **Level 2**, by his ruling of 2026-10-10: the addendum's "level 1 + phone" does not exist here — the phone starts
 * at level 2. **When**: inside his allowed hours when he has set them (R7's own window), so the broker's midnight
 * does not ring his phone at half past twelve; with no hours set, on the first tick that judges the day. Off with
 * neither a budget nor a prop limit: there is then nothing of the day's to say.
 *
 * **The prop firm's two limits are in it when set, and it fires on them alone** (PROP-1, owner's answer 2026-10-20):
 * its row is how the day review freezes the limits that were in force (D-648) — the percentages, the basis, and what
 * they came to in money when the basis is the day's start balance, which does not move.
 */
export const r15DayStart: GuardRule = {
  id: 'R15',
  judge({ facts, budget, drawdown, prop, fired }) {
    const { budget_bp, prop_open_risk_max_bp: riskBp, prop_floating_loss_max_bp: floatingBp } = facts.settings
    if (budget_bp === null && riskBp === null && floatingBp === null) return []
    if (budget === null || prop === null) return 'unavailable'
    if (hasFired(fired, 'R15', '', 0)) return []

    const { allowed_from_minute: from, allowed_to_minute: to } = facts.settings
    const local_minute = localMinuteOf(facts.brokerNowUnix, facts.brokerOffsetMinutes, facts.localOffsetMinutes)
    if (from !== null && to !== null && !withinHours(local_minute, from, to)) return []

    const perTradeBp = facts.limits.risk_pct_max_bp
    const inDrawdown = drawdown?.active === true
    const fixed = prop.basis === 'balance_sod'
    const measured: Measured = {
      ...(budget.budget_minor === null ? {} : { budget_minor: budget.budget_minor }),
      balance_at_day_start_minor: budget.balance_at_day_start_minor,
      halved_by_drawdown: budget.halved ? 1 : 0,
      in_drawdown: inDrawdown ? 1 : 0,
      ...(budget.lock === null ? {} : { lock_trigger_minor: budget.lock.trigger_minor, lock_level_minor: budget.lock.level_minor }),
      ...(prop.open_risk === null ? {} : { prop_open_risk_max_bp: prop.open_risk.limit_bp, ...(fixed ? { prop_open_risk_limit_minor: prop.open_risk.limit_minor } : {}) }),
      ...(prop.floating === null ? {} : { prop_floating_loss_max_bp: prop.floating.limit_bp, ...(fixed ? { prop_floating_loss_limit_minor: prop.floating.limit_minor } : {}) }),
      ...(prop.open_risk === null && prop.floating === null ? {} : { prop_basis: prop.basis }),
      ...(perTradeBp === null ? {} : { risk_per_trade_minor: riskBudgetMinor(inDrawdown ? Math.floor(perTradeBp / 2) : perTradeBp, budget.balance_at_day_start_minor) }),
    }
    return [{ rule: 'R15', level: 2, subject: '', step: 0, measured }]
  },
}
