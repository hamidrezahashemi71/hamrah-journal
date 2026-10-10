import { hasFired, positionSubject, type Fired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R13, R13a, R13b — the profit lock** (Addendum B, ruling B3 as v0.3 has it). All three are off until both of the
 * lock's settings hold a number.
 *
 * - **R13** (level 3): the day's P/L, floating included, reached the trigger. **Its stored alert is the lock**: once
 *   it has fired the lock holds until the broker day ends, even if the floating profit falls back below the trigger
 *   — there is no other state to keep, and a restart reads the same row.
 * - **R13a** (level 2, every 60 s until fixed): the lock holds and the stops of the open positions would leave the day
 *   below the lock level. `secured` is `budget.ts`'s: today's realized plus each position's P/L at its current stop.
 * - **R13b** (level 3): a position opened after the lock. Once per position. **"After" is the broker's clock against
 *   the broker's clock** (`data-integrity-reviewer`, 5L-B1): the alert's own time is the host's clock placed by an
 *   offset, which may sit up to a minute off the broker's, so R13 records the stamp of the newest deal it saw
 *   (`deals_until_unix`) and R13b flags the openings stamped later than that. A deal the lock's own read already
 *   held was opened before the lock, whatever the two clocks say.
 */
export const LOCK_REPEAT_SECONDS = 60

/** The alert that locked the day, when it has fired. */
export const lockOf = (fired: readonly Fired[]): Fired | undefined => fired.find((one) => one.rule === 'R13')

export const r13ProfitLock: GuardRule = {
  id: 'R13',
  judge({ facts, budget, fired }) {
    if (facts.settings.lock_trigger_bp === null || facts.settings.lock_level_bp === null) return []
    if (budget === null || budget.lock === null || facts.today === null) return 'unavailable'
    const { trigger_minor, level_minor } = budget.lock
    if (trigger_minor <= 0 || budget.day_pnl_minor < trigger_minor || hasFired(fired, 'R13', '', 0)) return []
    // Today's deals are oldest first; with none yet, the day's own start is before any deal it can hold.
    const deals_until_unix = facts.today.deals.at(-1)?.broker_time_unix ?? facts.dayStartUnix
    return [{
      rule: 'R13', level: 3, subject: '', step: 0,
      measured: {
        day_pnl_minor: budget.day_pnl_minor, trigger_minor, lock_level_minor: level_minor,
        balance_at_day_start_minor: budget.balance_at_day_start_minor, deals_until_unix,
      },
    }]
  },
}

export const r13aLockNotSecured: GuardRule = {
  id: 'R13a',
  judge({ facts, budget, fired }) {
    if (facts.settings.lock_trigger_bp === null || facts.settings.lock_level_bp === null) return []
    if (budget === null || budget.lock === null) return 'unavailable'
    const lock = lockOf(fired)
    if (lock === undefined || facts.positions.length === 0 || budget.secured.state === 'unknown') return []
    if (budget.secured.secured_minor >= budget.lock.level_minor) return []

    const step = Math.floor(Math.max(0, facts.brokerNowUnix - lock.broker_time_unix) / LOCK_REPEAT_SECONDS)
    if (hasFired(fired, 'R13a', '', step)) return []
    return [{
      rule: 'R13a', level: 2, subject: '', step,
      measured: { secured_minor: budget.secured.secured_minor, lock_level_minor: budget.lock.level_minor, open_positions: facts.positions.length },
    }]
  },
}

export const r13bOpenAfterLock: GuardRule = {
  id: 'R13b',
  judge({ facts, figures, fired }) {
    if (facts.settings.lock_trigger_bp === null || facts.settings.lock_level_bp === null) return []
    if (figures === null) return 'unavailable'
    const until = lockOf(fired)?.measured?.deals_until_unix
    if (typeof until !== 'number') return []

    return figures.openings
      .filter((deal) => deal.broker_time_unix > until)
      .filter((deal) => !hasFired(fired, 'R13b', positionSubject(deal.position_id), 0))
      .map((deal) => ({
        rule: 'R13b' as const, level: 3 as const, subject: positionSubject(deal.position_id), step: 0,
        measured: { symbol: deal.symbol, volume_lots_hundredths: deal.volume_lots_hundredths },
      }))
  },
}
