import { DAY_FACTS_VERSION, type DayFacts } from '../../../shared/schemas/day-review.ts'
import type { DayReviewInput } from './input.ts'
import { planFacts } from './plans.ts'
import { processFacts, timeFacts } from './process.ts'
import { riskFacts } from './risk.ts'
import { tradeFacts } from './trades.ts'

/**
 * **A day's computed facts** (DAY-REVIEW-1, D-541) — deterministic, no AI, and the same function for the preview he
 * sees before saving, the snapshot that is frozen when he saves, and the comparison that later says the day has
 * changed since. One builder, so the three cannot disagree.
 */
export function dayFacts(input: DayReviewInput): DayFacts {
  const trades = tradeFacts(input)
  return {
    facts_version: DAY_FACTS_VERSION,
    day: input.day,
    trades,
    process: processFacts(trades.rows),
    risk: riskFacts(input),
    plans: planFacts(input),
    time: timeFacts(trades.rows, input.settings),
  }
}

/**
 * **Whether the day has changed since a snapshot was taken**: the facts as stored against the facts as they compute
 * now. Not `updated_at` — the sync's blank-fills move that without changing anything he reviewed — and not a list of
 * what changed: the review says «تغییر بعد از مرور» and offers the snapshot again.
 *
 * **Left out of the comparison, because neither is an edit of the day** (`data-integrity-reviewer`):
 * - a source's `name` — renaming an AI in Settings renames it everywhere; the source is the same one, by its id;
 * - `time` and each trade's `in_window` — they are judged against his allowed hours as set NOW, so changing the hours
 *   today would mark every reviewed day as changed, and a snapshot taken again would freeze old trades against hours
 *   that were not in force. The snapshot keeps the hours it was taken under.
 */
export function factsDiffer(stored: DayFacts, now: DayFacts): boolean {
  return canonical(stored) !== canonical(now)
}

const NOT_AN_EDIT: ReadonlySet<string> = new Set(['name', 'time', 'in_window'])

/** JSON with every object's keys in one order, so two equal facts are one string whatever order they were built in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (key, inner: unknown) =>
    NOT_AN_EDIT.has(key) ? undefined : inner !== null && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : inner,
  )
}
