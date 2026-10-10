import { DAY_SECONDS } from '../broker-day.ts'
import type { AlertLevel } from '../schemas/alert-event.ts'
import { hasFired } from './facts.ts'
import type { GuardRule } from './rule.ts'

/**
 * **R14 — a position is still open shortly before the broker's day ends** (15 minutes: level 2; 5 minutes: level 3;
 * ruling B4, no overnight positions).
 *
 * **When the broker's day ends is his setting, and the rule is off until he sets it**: MetaTrader exposes no rollover
 * time through any call the connector may make, so it is measured by him (check V7, `recorder/README.md`) and typed
 * in — a minute of the BROKER's day. Read off the positions and the clock alone: it needs no deals and no recorder.
 *
 * Only the nearer step fires: inside the last five minutes it is the 5, whether or not the 15 was seen — a journal
 * started late says the more urgent thing once. Each step fires once per broker day.
 */
const STEPS: readonly { readonly minutes: number; readonly level: AlertLevel }[] = [
  { minutes: 5, level: 3 },
  { minutes: 15, level: 2 },
]

/** Seconds from now to the next time the broker's clock shows that minute of the day. Never zero: at it, the next. */
export function secondsToMinuteOfDay(brokerNowUnix: number, dayStartUnix: number, minute: number): number {
  const today = dayStartUnix + minute * 60
  return (today > brokerNowUnix ? today : today + DAY_SECONDS) - brokerNowUnix
}

export const r14BeforeDayEnd: GuardRule = {
  id: 'R14',
  judge({ facts, fired }) {
    const minute = facts.settings.rollover_minute
    if (minute === null || facts.positions.length === 0) return []

    const seconds_left = secondsToMinuteOfDay(facts.brokerNowUnix, facts.dayStartUnix, minute)
    const reached = STEPS.find((step) => seconds_left <= step.minutes * 60)
    if (reached === undefined) return []
    if (hasFired(fired, 'R14', '', reached.minutes)) return []
    return [{
      rule: 'R14', level: reached.level, subject: '', step: reached.minutes,
      measured: { open_positions: facts.positions.length, seconds_left, rollover_minute: minute },
    }]
  },
}
