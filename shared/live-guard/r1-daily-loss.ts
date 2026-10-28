import { riskBudgetMinor } from '../risk.ts'
import type { AlertLevel } from '../schemas/alert-event.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R1 — the day's loss reaches 50%, 75% and 100% of the daily limit** (levels 1, 2, 3).
 *
 * The limit is the account's own `daily_loss_max_bp` of the **balance at broker-day start**; the loss is the day's P/L
 * with the open positions' floating P/L in it. Each step fires once per broker day, and only the highest step reached
 * fires: a loss that jumps straight to the limit says "100%", not three alerts — and once a step has fired, no lower
 * one follows it when the loss comes back.
 *
 * Each alert records `deals_until_unix`, the stamp of the newest deal its own read held: R2 judges "after the limit"
 * from that, the broker's clock, and never from the alert's own time (`r2-open-after-limit.ts`).
 */
/** Where R1's level 2 is reached — what SURVIVE-1's «در خطر» reads for his own limit too (D-778). */
export const DAILY_LOSS_L2_PCT = 75

const STEPS: readonly { readonly percent: number; readonly level: AlertLevel }[] = [
  { percent: 100, level: 3 },
  { percent: DAILY_LOSS_L2_PCT, level: 2 },
  { percent: 50, level: 1 },
]

/** The step at which the day's limit is fully used — what R2 looks for among the fired. */
export const DAILY_LIMIT_REACHED = 100

export const r1DailyLoss: GuardRule = {
  id: 'R1',
  judge({ facts, figures, fired }) {
    const limitBp = facts.limits.daily_loss_max_bp
    if (limitBp === null) return []
    if (figures === null || facts.today === null) return 'unavailable'

    const limit_minor = riskBudgetMinor(limitBp, figures.balance_at_day_start_minor)
    const loss_minor = Math.max(0, -figures.day_pnl_minor)
    if (limit_minor <= 0) return []

    const reached = STEPS.find((step) => loss_minor * 100 >= limit_minor * step.percent)
    if (reached === undefined) return []
    if (fired.some((one) => one.rule === 'R1' && one.step >= reached.percent)) return []

    return [{
      rule: 'R1', level: reached.level, subject: '', step: reached.percent,
      measured: {
        day_pnl_minor: figures.day_pnl_minor,
        realized_minor: figures.realized_minor,
        floating_minor: figures.floating_minor,
        limit_minor,
        balance_at_day_start_minor: figures.balance_at_day_start_minor,
        // Today's deals are oldest first; with none yet, the day's own start is before any deal it can hold.
        deals_until_unix: facts.today.deals.at(-1)?.broker_time_unix ?? facts.dayStartUnix,
      },
    }]
  },
}
