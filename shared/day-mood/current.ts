import type { DayMood, Mood } from '../schemas/day-mood.ts'

/**
 * **The day's moods, read** (FIELD-1F, D-612) — pure, for the route's no-op and the header alike. `rows` are in the
 * order he set them, as `listDayMoods` returns them.
 */

/** The mood in force: the latest row, or none — «ثبت نشده». */
export function currentMood<Row extends Pick<DayMood, 'mood'>>(rows: readonly Row[]): Row | null {
  return rows.at(-1) ?? null
}

/**
 * Setting the mood already in force changes nothing — its note too (owner's answer Q3: only the mood is compared). Narrowed
 * by UX-9 item 2: «حالت الان؟» under a #result writes it again, as his answer (`from: 'result'` in `day-mood-routes.ts`).
 */
export function isSameMood(rows: readonly Pick<DayMood, 'mood'>[], mood: Mood): boolean {
  return currentMood(rows)?.mood === mood
}
