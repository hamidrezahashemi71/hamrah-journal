import { z } from 'zod'

/**
 * **The trigger registry — the one list of the moments a lesson may be tied to** (MENTOR-1A, D-917;
 * `HAMRAH_MENTOR_LIBRARY_SPEC.md` §4 merged with its 21-Oct amendment by the owner's ruling, 2026-11-03).
 *
 * Codes and their words only: WHEN a trigger fires and which lesson it picks is MENTOR-1B's (`selectTip`), not this
 * file's. The order is the spec table's — its priority — and the slot is the table's "where it is shown", which an
 * impression records. A lesson stores its codes as a JSON list (`lessons.triggers`) and an impression its one code and
 * slot; the database holds only their shape, so **adding a code is an entry here plus its words — never a migration**,
 * as a mistake's id is (D-450). A code is never renamed or reused once a lesson may hold it.
 */
export const LESSON_SLOTS = [
  'MOOD_BANNER', // under GREEN-2's Q1 banner
  'RESULT_MOOD', // under a #result's mood picker
  'GUARD_STRIP', // in the guard's strip, compact
  'TRADE_CARD', // under the #trade card
  'TODAY_COMPACT', // on today's page, compact
  'TODAY_TOP', // at the top of today's page
  'DAY_REVIEW', // in the day review
  'WEEKLY_REVIEW', // on the weekly review page
] as const

export type LessonSlot = (typeof LESSON_SLOTS)[number]

export const LessonSlotSchema = z.enum(LESSON_SLOTS)

export interface LessonTriggerDefinition {
  readonly code: string
  readonly slot: LessonSlot
}

export const LESSON_TRIGGERS = [
  { code: 'MOOD_END_OF_DAY', slot: 'MOOD_BANNER' }, // GREEN-2's Q1 banner is up
  { code: 'SECOND_LOSS_TODAY', slot: 'RESULT_MOOD' }, // the broker day's 2nd losing #result closes
  { code: 'AFTER_LOSS', slot: 'RESULT_MOOD' }, // a losing #result closes, not the 2nd
  { code: 'PLANNED_WIN', slot: 'RESULT_MOOD' }, // a winning #result whose #trade has its plan and no mistake tag (amendment)
  { code: 'NEAR_DAILY_CAP', slot: 'GUARD_STRIP' }, // risk used today ≥ 75 % of the daily budget
  { code: 'TRADE_COUNT_REACHED', slot: 'GUARD_STRIP' }, // `max_trades_per_day` reached
  { code: 'NO_PLAN_TRADE', slot: 'TRADE_CARD' }, // a fill with no plan behind it
  { code: 'NEWS_WINDOW', slot: 'TODAY_COMPACT' }, // ≤ 30 min to a high-impact event, no position open
  { code: 'PRE_SESSION', slot: 'TODAY_TOP' }, // the first open of the app on a broker day
  { code: 'GREEN_DAY_CLOSE', slot: 'DAY_REVIEW' }, // the review of a day with net R > 0 and no level-3 alert (amendment)
  { code: 'WEEKLY_REVIEW', slot: 'WEEKLY_REVIEW' }, // the weekly review page is opened
] as const satisfies readonly LessonTriggerDefinition[]

export type LessonTrigger = (typeof LESSON_TRIGGERS)[number]['code']

export const LESSON_TRIGGER_CODES = LESSON_TRIGGERS.map((trigger) => trigger.code) as [LessonTrigger, ...LessonTrigger[]]

export const LessonTriggerSchema = z.enum(LESSON_TRIGGER_CODES)

/** Whether a code from outside — an imported file's — is one of the registry's. */
export function isLessonTrigger(code: string): code is LessonTrigger {
  return (LESSON_TRIGGER_CODES as readonly string[]).includes(code)
}

/**
 * **Each trigger's name** — `FARSI_COPY_REVIEW.md` §111, APPROVED 2026-11-03. One table for the client's filter, chips and form
 * (and MENTOR-1B's "why now"), in `shared/` as `MOOD_LABELS` is, so no two places name a trigger differently.
 */
export const TRIGGER_LABELS: Readonly<Record<LessonTrigger, { readonly fa: string; readonly en: string }>> = {
  MOOD_END_OF_DAY: { fa: 'حال پایان روز', en: 'End-of-day mood' },
  SECOND_LOSS_TODAY: { fa: 'ضرر دوم امروز', en: 'Second loss today' },
  AFTER_LOSS: { fa: 'بعد از ضرر', en: 'After a loss' },
  PLANNED_WIN: { fa: 'سود با پلن', en: 'A planned win' },
  NEAR_DAILY_CAP: { fa: 'نزدیک سقف روزانه', en: 'Near the daily cap' },
  TRADE_COUNT_REACHED: { fa: 'سقف تعداد معامله', en: 'Trade count reached' },
  NO_PLAN_TRADE: { fa: 'معامله بدون پلن', en: 'A trade with no plan' },
  NEWS_WINDOW: { fa: 'پنجرهٔ خبر', en: 'News window' },
  PRE_SESSION: { fa: 'شروع روز معاملاتی', en: 'Start of the trading day' },
  GREEN_DAY_CLOSE: { fa: 'پایان روز سبز', en: 'End of a green day' },
  WEEKLY_REVIEW: { fa: 'مرور هفتگی', en: 'Weekly review' },
}
