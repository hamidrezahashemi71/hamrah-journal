import { groupSubject, hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R9 — the risk used today is over the daily risk budget** (level 3; Addendum B §5: "a position open or an SL move
 * makes WC > B").
 *
 * The figures are `budget.ts`'s. It needs a position open: a realized loss alone is R1's alert, and nothing he can
 * still act on here. The subject is the open positions, so a new leg alerts again and the same legs never twice.
 *
 * When the risk used is unknown — a position with no stop, an unpriced symbol — there is no number to judge, and none
 * is guessed: the day view says which, and R3 is already repeating at level 3.
 */
export const r9Budget: GuardRule = {
  id: 'R9',
  judge({ facts, budget, fired }) {
    if (facts.settings.budget_bp === null) return []
    if (budget === null || budget.budget_minor === null) return 'unavailable'
    if (budget.used.state === 'unknown' || facts.positions.length === 0) return []

    const subject = groupSubject(facts.positions.map((position) => position.ticket))
    if (budget.used.used_minor <= budget.budget_minor || hasFired(fired, 'R9', subject, 0)) return []
    return [{
      rule: 'R9', level: 3, subject, step: 0,
      measured: {
        budget_minor: budget.budget_minor, used_minor: budget.used.used_minor, realized_loss_minor: budget.realized_loss_minor,
        open_risk_minor: budget.used.open_risk_minor, positions: facts.positions.length, halved_by_drawdown: budget.halved ? 1 : 0,
      },
    }]
  },
}
