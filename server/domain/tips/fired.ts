import { LESSON_TRIGGER_CODES, type LessonTrigger } from '../../../shared/lessons/triggers.ts'
import type { TipEvents } from '../../../shared/tips/events.ts'
import { TIP_REASON_RULES } from '../../../shared/tips/reasons.ts'
import type { Position } from './select-tip.ts'

/**
 * **Which of the day's moments hold now, in the registry's priority order** (MENTOR-1B, spec §4's "fires when") — pure,
 * from facts the journal already keeps; `selectTip` then decides what, if anything, each is shown.
 *
 * Not fired in 1B, and said (D-row): NEWS_WINDOW (scope-warden's cut — it needs a "next release" reading the calendar
 * does not give yet) and WEEKLY_REVIEW (there is no weekly review page). GREEN_DAY_CLOSE is the review's own question
 * (`firedOnReview`), asked of a reviewed day rather than of today.
 */
export interface TodayFacts {
  /** The day's cards read by `tipEventsOf`. */
  readonly events: TipEvents
  /** GREEN-2's Q1 gate is up — a mood of his end moods logged today (`moodGate`). */
  readonly moodGateOpen: boolean
  /** The daily budget and what today used of it, only when both are known (`GuardStatus.budget`). */
  readonly budget: { readonly used_minor: number; readonly budget_minor: number } | null
  /** Today's trades against his most (`GuardStatus.trades`), only when he set one. */
  readonly trades: { readonly n: number; readonly max: number } | null
  /** This look is his first open of the journal on this broker day. */
  readonly firstLook: boolean
}

/** The moment of his first open of the day — asked once a broker day; the look remembers having asked it. */
export const FIRST_OPEN: LessonTrigger = 'PRE_SESSION'

/** 75 % of the budget, in whole minor units — `used × 4 ≥ budget × 3`, no fraction anywhere (rule 1). */
const nearCap = (budget: TodayFacts['budget']): boolean => budget !== null && budget.budget_minor > 0 && budget.used_minor * 4 >= budget.budget_minor * 3

export function firedToday(facts: TodayFacts): LessonTrigger[] {
  const holds: Partial<Record<LessonTrigger, boolean>> = {
    MOOD_END_OF_DAY: facts.moodGateOpen,
    SECOND_LOSS_TODAY: facts.events.SECOND_LOSS_TODAY !== null,
    AFTER_LOSS: facts.events.AFTER_LOSS !== null,
    PLANNED_WIN: facts.events.PLANNED_WIN !== null,
    NEAR_DAILY_CAP: nearCap(facts.budget),
    TRADE_COUNT_REACHED: facts.trades !== null && facts.trades.n >= facts.trades.max,
    NO_PLAN_TRADE: facts.events.NO_PLAN_TRADE !== null,
    PRE_SESSION: facts.firstLook,
  }
  return LESSON_TRIGGER_CODES.filter((code) => holds[code] === true)
}

/** A reviewed day's frozen facts: its net R (hundredths, null when not known) and whether a level-3 alert rang. */
export interface ReviewedFacts {
  readonly r_sum_hundredths: number | null
  readonly level3: boolean
}

/** GREEN_DAY_CLOSE: the review of a day with net R above zero and no level-3 alert (the amendment). */
export function firedOnReview(facts: ReviewedFacts): LessonTrigger[] {
  return facts.r_sum_hundredths !== null && facts.r_sum_hundredths > 0 && !facts.level3 ? ['GREEN_DAY_CLOSE'] : []
}

/**
 * **Dropped, not queued** (spec rule 1; the owner's override keeps it for the moments of the day): a moment seen firing
 * while a position is open is dropped for the rest of the broker day, so its fact still holding once flat does not bring
 * it back. A moment already shown today is neither asked again nor dropped. Which moments a look asks `selectTip`
 * about, and which it adds to the day's dropped ones.
 */
export function momentsToAsk(
  fired: readonly LessonTrigger[],
  position: Position,
  { dropped, shownToday }: { readonly dropped: ReadonlySet<string>; readonly shownToday: ReadonlySet<string> },
): { readonly ask: LessonTrigger[]; readonly drop: LessonTrigger[] } {
  const fresh = fired.filter((code) => !dropped.has(code) && !shownToday.has(code))
  const drop = position === 'OPEN' ? fresh.filter((code) => TIP_REASON_RULES[code].whileOpen === 'dropped') : []
  return { ask: fresh.filter((code) => !drop.includes(code)), drop }
}
