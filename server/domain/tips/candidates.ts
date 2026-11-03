import { brokerMidnight, DAY_SECONDS } from '../../../shared/broker-day.ts'
import type { Lesson, LessonImpression } from '../../../shared/schemas/lesson.ts'

/**
 * **Which lessons may be shown, and what the journal has shown of each** (MENTOR-1B, spec §4 rules 3–4) — pure: the
 * impressions are passed in, already cut at the instant asked about.
 */

/** Broker days from `earlier` to `later` — by the days' own dates, so a weekend counts as the days it is. */
export const daysApart = (later: string, earlier: string): number => (brokerMidnight(later) - brokerMidnight(earlier)) / DAY_SECONDS

/** What has been shown of one lesson: its latest showing, the latest day it was seen on, and how often «الان نه». */
export interface Shown {
  readonly lastAtMs: number
  readonly lastDay: string
  readonly notNow: number
}

/**
 * **The day a showing was seen on**: the later of the day it is filed under and the date it was shown at (his offset is
 * in `shown_at`). They differ for GREEN_DAY_CLOSE, filed on the reviewed day and shown when he opens the review —
 * days later — and the gap must run from when he saw it (`data-integrity-reviewer`'s MODERATE on MENTOR-1B). Never
 * earlier than either, so the gap can only be kept longer, never cut short.
 */
export const seenDay = (row: Pick<LessonImpression, 'broker_day' | 'shown_at'>): string => {
  const shownOn = row.shown_at.slice(0, 10)
  return shownOn > row.broker_day ? shownOn : row.broker_day
}

/** Each lesson's record over the impressions given — any account's: the library is the journal's, and he is one reader. */
export function shownOf(impressions: readonly LessonImpression[]): ReadonlyMap<string, Shown> {
  const shown = new Map<string, Shown>()
  for (const row of impressions) {
    const at = Date.parse(row.shown_at)
    const day = seenDay(row)
    const before = shown.get(row.lesson_id)
    shown.set(row.lesson_id, {
      lastAtMs: before === undefined || at > before.lastAtMs ? at : before.lastAtMs,
      lastDay: before === undefined || day > before.lastDay ? day : before.lastDay,
      notNow: (before?.notNow ?? 0) + (row.response === 'NOT_NOW' ? 1 : 0),
    })
  }
  return shown
}

/** ACTIVE, not deleted, and the journal's or this account's own — a DRAFT or an ARCHIVED lesson is never shown. */
export const mayShow = (lesson: Lesson, accountId: string): boolean =>
  lesson.status === 'ACTIVE' && lesson.deleted_at === null && (lesson.account_id === null || lesson.account_id === accountId)

/** Outside the repeat gap: never shown, or last shown at least `gapDays` broker days before `day` (0: no gap). */
export const outsideGap = (shown: Shown | undefined, day: string, gapDays: number): boolean =>
  shown === undefined || daysApart(day, shown.lastDay) >= gapDays
