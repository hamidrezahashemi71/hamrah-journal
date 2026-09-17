import { settlementCounts, type CardKindId } from './card-kinds/index.ts'

/**
 * **A day's trades set beside its results** (14f, D-221) — a tally, never an error.
 *
 * A trade opened today and closed tomorrow has no result today, and nothing here can tell that apart from a
 * forgotten result. So this states two counts and stops; he knows which case it is because he was there. An
 * alarm that is wrong on every overnight position is one he learns to ignore on the day it is right.
 *
 * Derived from the day's live cards every time, never stored (D-003). `null` — say nothing — when the counts
 * agree, or when there are no trades to close: a day that is fine is silent, which is safe now that silence
 * no longer stands in for "not checked" (D-220).
 *
 * It becomes an error only when the terminal can say a position is closed — `PHASE2_MT5_FILL_SPEC.md`
 * Amendment 2 §13.3 — and that is where it goes, not here.
 */

export interface DayTally {
  /** Cards of the kind that is closed — trades. */
  readonly opened: number
  /** Cards of the kind that closes it — results. */
  readonly settled: number
}

/** The counts come from the registry (`settlementCounts`); this decides only when they are worth saying. */
export function dayTally(kinds: readonly CardKindId[]): DayTally | null {
  const counts = settlementCounts(kinds)
  if (counts === null) return null
  return counts.opened === 0 || counts.opened === counts.settled ? null : counts
}
