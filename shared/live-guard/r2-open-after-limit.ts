import { hasFired, positionSubject } from './facts.ts'
import { DAILY_LIMIT_REACHED } from './r1-daily-loss.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R2 — a position opened after the day's loss reached the limit** (level 3). Once per position.
 *
 * **"After" is the broker's clock against the broker's clock** (5L-B2, as R13b is): R1's alert time is the host's
 * clock placed by an offset, which may sit up to a minute off the broker's, so R1 records the stamp of the newest deal
 * it saw (`deals_until_unix`) and R2 flags the openings stamped later than that. A deal the limit's own read already
 * held was opened before the limit, whatever the two clocks say.
 *
 * A 100% alert stored before R1 recorded that stamp has only its own time, and is judged by it — the old comparison,
 * for what is left of that one broker day.
 */
export const r2OpenAfterLimit: GuardRule = {
  id: 'R2',
  judge({ facts, figures, fired }) {
    if (facts.limits.daily_loss_max_bp === null) return []
    if (figures === null) return 'unavailable'
    const limit = fired.find((one) => one.rule === 'R1' && one.step === DAILY_LIMIT_REACHED)
    if (limit === undefined) return []
    const stamp = limit.measured?.deals_until_unix
    const until = typeof stamp === 'number' ? stamp : limit.broker_time_unix

    return figures.openings
      .filter((deal) => deal.broker_time_unix > until)
      .filter((deal) => !hasFired(fired, 'R2', positionSubject(deal.position_id), 0))
      .map((deal) => ({
        rule: 'R2' as const, level: 3 as const, subject: positionSubject(deal.position_id), step: 0,
        measured: { symbol: deal.symbol, volume_lots_hundredths: deal.volume_lots_hundredths },
      }))
  },
}
