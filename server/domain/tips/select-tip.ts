import type { LessonSlot, TipReason } from '../../../shared/lessons/triggers.ts'
import type { Lesson, LessonImpression } from '../../../shared/schemas/lesson.ts'
import type { TipSettings } from '../../../shared/schemas/tip-settings.ts'
import { TIP_REASON_RULES } from '../../../shared/tips/reasons.ts'
import { isFirstTip, isOpenTradeTip } from '../../../shared/tips/seed-tips.ts'
import { mayShow, outsideGap, shownOf } from './candidates.ts'
import { byRule4, inOfferOrder, strengthFirst } from './order.ts'

/**
 * **`selectTip` — which lesson, if any, is shown for one reason now** (MENTOR-1B; `HAMRAH_MENTOR_LIBRARY_SPEC.md` §4 with
 * its 21-Oct amendment, the owner's override of 2026-11-02 and his rulings R2, R5–R7 of 2026-11-03). Pure: the state,
 * the library and every impression are passed in, `now` cuts the impressions at the instant asked about, and nothing
 * here reads a clock or writes. No model is anywhere in the path (spec §1).
 *
 * In order, each a way to answer nothing — silence is allowed:
 * 1. «حداکثر نکته در روز» 0 turns every tip off.
 * 2. A moment of the day is **dropped, not queued**, while a position is open; the mentor's rotation is not (override).
 * 3. A moment is shown once a broker day; the rotation many times.
 * 4. The cap counts the day's tips of this account but the two stop moments, which it never refuses (R5); the rotation
 *    leaves the last one to a moment of the day (R7).
 * 5. **No tip was ever shown: T2, if it is active — or nothing** (R2).
 * 6. ACTIVE lessons of the journal or this account; tagged for the reason (the rotation: all); outside the repeat gap —
 *    waived for the stop moments, one day for T10 while a position is open (R6).
 * 7. Offered T10 first while open (rotation), then strengths if they lead (rule 7), then rule 4's order.
 * 8. PRE_SESSION with none: the least recently shown pinned lesson not shown today (rule 5; the gap is the pin's to
 *    waive — a pinned lesson is one he asked to see at day start).
 */
export type Position = 'OPEN' | 'FLAT' | 'UNKNOWN'

export interface TipState {
  readonly accountId: string
  readonly brokerDay: string
  readonly reason: TipReason
  /** OPEN only when known open; UNKNOWN is not open here — a tip is a voice, never a gate (D-row). */
  readonly position: Position
  readonly settings: Pick<TipSettings, 'max_per_day' | 'repeat_gap_days'>
}

export interface TipChoice {
  readonly lesson: Lesson
  readonly reason: TipReason
  readonly slot: LessonSlot
}

export function selectTip(state: TipState, lessons: readonly Lesson[], impressions: readonly LessonImpression[], now: Date): TipChoice | null {
  const rule = TIP_REASON_RULES[state.reason]
  const open = state.position === 'OPEN'
  if (state.settings.max_per_day === 0 || (open && rule.whileOpen === 'dropped')) return null
  const seen = impressions.filter((row) => Date.parse(row.shown_at) <= now.getTime())
  const today = seen.filter((row) => row.account_id === state.accountId && row.broker_day === state.brokerDay)
  if (rule.perDay === 'once' && today.some((row) => row.trigger_code === state.reason)) return null
  const counted = today.filter((row) => TIP_REASON_RULES[row.trigger_code].cap === 'counted').length
  if (rule.cap === 'counted' && counted + rule.leaves >= state.settings.max_per_day) return null

  const pool = lessons.filter((lesson) => mayShow(lesson, state.accountId))
  const chosen = (lesson: Lesson | undefined): TipChoice | null => (lesson === undefined ? null : { lesson, reason: state.reason, slot: rule.slot })
  // Two lessons sourced as T2 (one copied by hand): the lowest id, so the answer never hangs on the order read.
  if (seen.length === 0) return chosen(pool.filter(isFirstTip).toSorted((a, b) => (a.id < b.id ? -1 : 1))[0])

  const shown = shownOf(seen)
  const leads = (lesson: Lesson): boolean => open && rule.whileOpenLead === 'open-trade-tip' && isOpenTradeTip(lesson)
  const gapOf = (lesson: Lesson): number => (rule.gap === 'waived' ? 0 : leads(lesson) ? 1 : state.settings.repeat_gap_days)
  const tagged = rule.candidates === 'every-active' ? pool : pool.filter((lesson) => (lesson.triggers as readonly string[]).includes(state.reason))
  const eligible = tagged.filter((lesson) => outsideGap(shown.get(lesson.id), state.brokerDay, gapOf(lesson)))
  const offered = inOfferOrder(eligible, shown, { leads, strengthsFirst: strengthFirst(rule, seen, lessons, state.brokerDay) })
  if (offered.length > 0 || rule.fallback === 'none') return chosen(offered[0])

  const pinned = pool.filter((lesson) => lesson.pinned && shown.get(lesson.id)?.lastDay !== state.brokerDay)
  return chosen(pinned.toSorted(byRule4(shown))[0])
}
