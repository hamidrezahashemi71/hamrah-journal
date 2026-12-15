import { balanceShown, moodGate } from '../../shared/day-mood/gate.ts'
import { missedUrgeOpen } from '../../shared/day-mood/missed-urge.ts'
import { dayEndMs } from '../../shared/day-pause/rule.ts'
import { r29MoodGate } from '../../shared/live-guard/r29-mood-gate.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { DayRulesToday } from '../../shared/schemas/day-mood.ts'
import type { Db } from '../db/connection.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { pauseInForceAt } from '../repository/day-pauses.ts'
import { listDayMoods } from '../repository/day-moods.ts'
import { countAwaitingDayGate } from '../repository/executor-orders.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { lastMissedAt } from '../repository/plan-missed.ts'
import { isMutedToday } from '../repository/telegram-skips.ts'
import { dayEdgeOf } from './account-broker-day.ts'

/**
 * **Today's day rules, as one answer** (GREEN-2, D-666) — the gate and the balance switch on the header's own day, named
 * with the trading day's end by `dayEdgeOf` (`headerCallDay`'s reading; PAUSE-1, D-1122), so the day and its end are one
 * answer. A read: nothing is written, and the gate is derived from the rows every time — so a rollover clears it by itself.
 * Lifted out of `GET /api/day-mood/accounts/:id/today` unchanged (SCAN-1, D-1191), so the route and a reader of the day's
 * state elsewhere ask one function.
 */
export function todayOf(db: Db, account: Account, instant: Date): DayRulesToday {
  const edge = dayEdgeOf(db, account, instant)
  const day = edge?.day ?? null
  const settings = getGuardSettings(db, account.id)
  const gated = day === null ? null : moodGate(listDayMoods(db, account.id, day), settings.end_moods)
  const ended = day === null ? null : getDayEnd(db, account.id, day)
  const missedAt = lastMissedAt(db, account.id)
  return {
    day,
    // His silence of R29's line for this broker day quiets the banner too (UX-8 B1); the gate itself is unchanged.
    gate: gated === null || day === null ? null : { mood: gated.mood, at: gated.at, silenced: isMutedToday(db, { account_id: account.id, broker_day: day, rule: r29MoodGate.id, subject: '' }) },
    balance_shown: balanceShown(settings.balance_intraday, account.account_type),
    day_end: ended === null ? null : { ended_by: ended.ended_by, at: ended.ended_at, note: ended.end_note },
    missed_urge: missedAt !== null && missedUrgeOpen(missedAt, instant, settings.missed_urge_minutes) ? { at: missedAt } : null,
    first_touch_warning: settings.first_touch_warning,
    pause: pauseInForceAt(db, account.id, instant.toISOString()), // PAUSE-1: in force now, by its own instants — no day to name
    live_orders: countAwaitingDayGate(db, account.id, instant.getTime()),
    trading_day: edge === null ? null : { ends_at: new Date(dayEndMs(edge)).toISOString(), clock: edge.clock },
  }
}
