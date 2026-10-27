import type { DayFacts } from '../schemas/day-facts.ts'

/**
 * **The simulator's one-screen session result** (SIM-3 item 5, D-757): the played day's facts, the daily review's own
 * `dayFacts` — the same numbers the review would freeze, computed once on the server — tagged as the simulator's.
 * Served by the SIM journal alone (`/api/day-review/…/sim-result`); his journal answers it 404.
 */
export interface SimDayResult {
  readonly mode: 'SIM'
  readonly currency: string
  readonly facts: DayFacts
}
