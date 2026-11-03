import type { DayFacts } from '../../shared/schemas/day-review.ts'

/**
 * **A day's facts now, as v8 held them** (and so without v10's `entries` and `sweep`, and v11's `survive`, too) — for the tests that build an older snapshot by spreading today's facts and
 * reading the newer keys away. v9 (GREEN-3) changed one nested block, `plans` (`missed_n`, the `missed` state), so its
 * keys cannot be read away by spreading `undefined` over the top as v2…v8's were.
 */
export function withoutV9(facts: DayFacts): Record<string, unknown> {
  const { missed_n: missed, ...plans } = facts.plans
  return {
    ...facts,
    plans: { ...plans, open_n: plans.open_n + missed, rows: plans.rows.map((row) => (row.state === 'missed' ? { ...row, state: 'open' } : row)) },
    missed: undefined,
    exits: undefined,
    day_end: undefined,
    entries: undefined, // v10 (EXEC-1)
    sweep: undefined,
    survive: undefined, // v11 (SURVIVE-1)
    waiting: undefined, // v12 (WAIT-1)
    tips: undefined, // v13 (MENTOR-1B)
  }
}
