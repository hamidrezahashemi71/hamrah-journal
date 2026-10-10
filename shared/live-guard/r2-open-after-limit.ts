import { hasFired, positionSubject } from './facts.ts'
import { DAILY_LIMIT_REACHED } from './r1-daily-loss.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R2 — a position opened after the day's loss reached the limit** (level 3). "After" is after R1's 100% alert
 * fired, by the broker's clock on both: the opening deal's own stamp against the alert's. Once per position.
 */
export const r2OpenAfterLimit: GuardRule = {
  id: 'R2',
  judge({ facts, figures, fired }) {
    if (facts.limits.daily_loss_max_bp === null) return []
    if (figures === null) return 'unavailable'
    const limit = fired.find((one) => one.rule === 'R1' && one.step === DAILY_LIMIT_REACHED)
    if (limit === undefined) return []

    return figures.openings
      .filter((deal) => deal.broker_time_unix > limit.broker_time_unix)
      .filter((deal) => !hasFired(fired, 'R2', positionSubject(deal.position_id), 0))
      .map((deal) => ({
        rule: 'R2' as const, level: 3 as const, subject: positionSubject(deal.position_id), step: 0,
        measured: { symbol: deal.symbol, volume_lots_hundredths: deal.volume_lots_hundredths, seconds_after_limit: deal.broker_time_unix - limit.broker_time_unix },
      }))
  },
}
