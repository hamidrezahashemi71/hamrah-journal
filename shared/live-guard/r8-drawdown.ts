import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R8 — the equity is 3% below the account's closed-balance peak** (level 2; rule 15c: per-trade risk halves).
 *
 * The verdict is `drawdownOf`'s (`day-figures.ts`), computed once so R4 halves its limit by the very same answer.
 * It fires once per broker day; the halving lasts for as long as the drawdown does.
 */
export const r8Drawdown: GuardRule = {
  id: 'R8',
  judge({ facts, drawdown, fired }) {
    const limitBp = facts.settings.drawdown_max_bp
    if (limitBp === null) return []
    if (drawdown === null) return 'unavailable'
    if (!drawdown.active || hasFired(fired, 'R8', '', 0)) return []
    return [{
      rule: 'R8', level: 2, subject: '', step: 0,
      measured: {
        peak_balance_minor: drawdown.peak_balance_minor, equity_minor: facts.account.equity_minor,
        drawdown_minor: drawdown.drawdown_minor, drawdown_max_bp: limitBp,
      },
    }]
  },
}
