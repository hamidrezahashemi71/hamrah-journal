import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R3 — an open position has no stop after N seconds** (level 2 or 3, repeated every 60 s until one is set).
 *
 * Read off the position itself: no stop on it now, and open for longer than the limit — both on the broker's clock, so
 * it needs neither the recorder nor today's deals, and an account where expert advisors are forbidden is guarded the
 * same way. A stop the opening order carried is on the position from its first second, so it never fires.
 *
 * **Level 3 while a daily risk budget or the prop firm's open-risk limit is set** (his rulings, 2026-10-10 and
 * 2026-10-20; Addendum B §4): a stopless position makes the risk open unknown, so neither can be judged until the stop
 * is there.
 *
 * `step` is the repeat: 0 at N seconds, 1 a minute later. Only the current one fires, so a journal started ten minutes
 * into a stopless trade says so once, not ten times.
 */
export const REPEAT_SECONDS = 60

export const r3NoStop: GuardRule = {
  id: 'R3',
  judge({ facts, fired }) {
    const limit = facts.settings.no_stop_seconds
    if (limit === null) return []
    const level = facts.settings.budget_bp === null && facts.settings.prop_open_risk_max_bp === null ? 2 : 3

    return facts.positions.flatMap((position) => {
      if (position.stop_scaled !== null) return []
      const seconds_without_stop = facts.brokerNowUnix - position.opened_broker_time_unix
      if (seconds_without_stop < limit) return []
      const step = Math.floor((seconds_without_stop - limit) / REPEAT_SECONDS)
      if (hasFired(fired, 'R3', position.ticket, step)) return []
      return [{
        rule: 'R3' as const, level, subject: position.ticket, step,
        measured: { symbol: position.symbol, volume_lots_hundredths: position.volume_lots_hundredths, seconds_without_stop },
      }]
    })
  },
}
