import { formatScaled } from '../../../shared/price.ts'
import { firedInstantMs, type PlanCondition, type PlanConditionEvent } from '../../../shared/schemas/plan-condition.ts'
import { localDateTime } from '../../../shared/time.ts'
import type { Words } from '../../app/locale/words.ts'
import type en from './locale/en.ts'

/**
 * **A rule that fired, as one line** (SIG-A engine, D-860). Pure.
 *
 * The time is his clock's, as every time on the day view (the shadow list's rule, D-856): the instant it fired, placed by
 * the broker's offset stored with it. The level is the one it was judged against, at the scale it was stored at — so the
 * line stays true after the plan is edited. Nothing here colours or raises it: a record, read by scanning (S5).
 */
export function conditionLine(event: PlanConditionEvent, words: Words<typeof en>): string {
  const time = localDateTime(new Date(firedInstantMs(event)).toISOString()).slice(11, 16)
  const price = (scaled: number | null): string => (scaled === null ? '' : formatScaled(scaled, event.price_scale))
  // An invalidation always names its kind (the schema and `plan_condition_kind_goes_with_an_invalidation`).
  if (event.condition === 'INVALIDATION' && event.invalidation_kind !== null) return words.invalidation[event.invalidation_kind][event.side](price(event.level_scaled), time)
  if (event.condition === 'ONE_R') return words.oneR(price(event.level_scaled), time)
  if (event.condition === 'LEG2') return words.leg2[event.side](time)
  if (event.condition === 'STRUCTURAL_CANCEL') return words.structural(price(event.level_scaled), time)
  return words.exit(time)
}

/** The rule that fired last today — the latest minute, then the latest written. Null for none. */
export function latestCondition(events: readonly PlanConditionEvent[]): PlanConditionEvent | null {
  return events.reduce<PlanConditionEvent | null>((latest, event) => (latest === null || event.fired_time >= latest.fired_time ? event : latest), null)
}

/**
 * **The strip's one line** (scope-warden: the latest rule only — every rule that fired is on its plan's card). Null
 * when nothing has fired today.
 */
export function stripCondition(events: readonly PlanConditionEvent[], words: Words<typeof en>): { condition: PlanCondition; line: string } | null {
  const latest = latestCondition(events)
  return latest === null ? null : { condition: latest.condition, line: conditionLine(latest, words) }
}

/**
 * **What fired since the last read, for the sound** — the ids not seen before. `seen` is null before the first answer:
 * what was already there when the page opened plays nothing, so a reload never chimes for the morning's rules.
 */
export function firedSince(seen: ReadonlySet<string> | null, events: readonly PlanConditionEvent[]): readonly PlanConditionEvent[] {
  return seen === null ? [] : events.filter((event) => !seen.has(event.id))
}
