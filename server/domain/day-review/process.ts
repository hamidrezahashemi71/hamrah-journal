import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import type { DayFacts, TradeFact } from '../../../shared/schemas/day-review.ts'

/**
 * **How the day was traded, counted over its trades** (D-541) — process first, P/L second.
 *
 * Counts only, each beside the `n` it is out of: nothing here is a rate, and nothing is a pattern — one day is not one.
 * "Not answered" is its own count throughout: a question he has not answered is never added to the no's.
 */
export function processFacts(rows: readonly TradeFact[]): DayFacts['process'] {
  const count = (holds: (row: TradeFact) => boolean): number => rows.filter(holds).length
  return {
    n: rows.length,
    setup_named_n: count((row) => row.setup_id !== null),
    checklist: {
      complete: count((row) => row.checklist === 'complete'),
      incomplete: count((row) => row.checklist === 'incomplete'),
      unanswered: count((row) => row.checklist === 'unanswered'),
      none: count((row) => row.checklist === 'none'),
    },
    adherence: {
      yes: count((row) => row.adherence === 'YES'),
      partly: count((row) => row.adherence === 'PARTLY'),
      no: count((row) => row.adherence === 'NO'),
      unanswered: count((row) => row.adherence === null),
    },
    // In the registry's order, and only the tags that were used: a tag nobody ticked is not a zero worth a row.
    mistakes: MISTAKE_IDS.flatMap((tag) => {
      const n = count((row) => row.mistake_tags.includes(tag))
      return n === 0 ? [] : [{ tag, n }]
    }),
    without_reason_n: count((row) => !row.has_reason),
  }
}

/** Entries inside and outside his allowed hours. With no hours set both are zero and `window` says why. */
export function timeFacts(rows: readonly TradeFact[], settings: { readonly allowed_from_minute: number | null; readonly allowed_to_minute: number | null }): DayFacts['time'] {
  const { allowed_from_minute: from, allowed_to_minute: to } = settings
  return {
    window: from === null || to === null ? null : { from_minute: from, to_minute: to },
    inside_n: rows.filter((row) => row.in_window === true).length,
    outside_n: rows.filter((row) => row.in_window === false).length,
  }
}
