import type { Lesson, LessonImpression } from '../../../shared/schemas/lesson.ts'
import type { TipReasonRule } from '../../../shared/tips/reasons.ts'
import { daysApart, type Shown } from './candidates.ts'

/**
 * **The order candidates are offered in** (MENTOR-1B, spec §4 rules 4 and 7) — fully deterministic: the same lessons
 * and impressions, in any order, give the same first lesson.
 */

/** Spec rule 7 (G-RES, owner 2026-10-21): at least this share of the trailing week's tips are STRENGTH lessons. */
export const STRENGTH_TARGET_PERCENT = 67

/** The trailing seven broker days, `day` included. */
export const STRENGTH_WINDOW_DAYS = 7

/**
 * Whether STRENGTH lessons go first: always in a failure's slot (a loss answered with what he does when he does it
 * right), never under the Q1 stop rule, and otherwise while the trailing week's share is under target — a week with no
 * tip yet is under it, so the journal starts with strengths. A tip of a lesson no longer in the library is not counted.
 */
export function strengthFirst(rule: TipReasonRule, impressions: readonly LessonImpression[], lessons: readonly Lesson[], day: string): boolean {
  if (rule.strength !== 'by-share') return rule.strength === 'always-first'
  const polarity = new Map(lessons.map((lesson) => [lesson.id, lesson.polarity]))
  let known = 0
  let strengths = 0
  for (const row of impressions) {
    const apart = daysApart(day, row.broker_day)
    const of = polarity.get(row.lesson_id)
    if (apart < 0 || apart >= STRENGTH_WINDOW_DAYS || of === undefined) continue
    known += 1
    if (of === 'STRENGTH') strengths += 1
  }
  return strengths * 100 < STRENGTH_TARGET_PERCENT * known || known === 0
}

/** Spec rule 4: never shown → shown longest ago → fewest «الان نه» → lowest id. */
export function byRule4(shown: ReadonlyMap<string, Shown>) {
  return (a: Lesson, b: Lesson): number => {
    const sa = shown.get(a.id)
    const sb = shown.get(b.id)
    if (sa === undefined || sb === undefined) {
      if (sa !== sb) return sa === undefined ? -1 : 1
    } else {
      if (sa.lastAtMs !== sb.lastAtMs) return sa.lastAtMs - sb.lastAtMs
      if (sa.notNow !== sb.notNow) return sa.notNow - sb.notNow
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  }
}

/** The candidates in offer order: a leading lesson first (T10 while a position is open), then strengths if they lead. */
export function inOfferOrder(
  candidates: readonly Lesson[],
  shown: ReadonlyMap<string, Shown>,
  { leads, strengthsFirst }: { readonly leads: (lesson: Lesson) => boolean; readonly strengthsFirst: boolean },
): Lesson[] {
  const rank = (lesson: Lesson): number => (leads(lesson) ? 0 : strengthsFirst && lesson.polarity === 'STRENGTH' ? 1 : 2)
  const rule4 = byRule4(shown)
  return candidates.toSorted((a, b) => rank(a) - rank(b) || rule4(a, b))
}
