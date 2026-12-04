/**
 * **The page's memory of the guard's last read** (GUARD-BOX-1 C5, D-1143) — pure transitions, held by `MtReadScope`.
 *
 * - **An answer** of this account's watching guard is an advance when it identifies a new read: on the journal, a new
 *   `at` (the guard's instant of its read); on a played clock, any new answer — there `at` is the played time, which moves
 *   in whole played minutes (SIM-K2), so at ×1 a new read would carry the same `at` for a minute. The moment the page saw
 *   it is taken on `performance.now()`, which no clock setting moves.
 * - **Forgotten** on waking — `visibilitychange`, `pageshow`, `resume`, and a drift of more than 2 s between `Date.now()`
 *   and `performance.now()` (a laptop that slept). Until the next answer arrives no age is fresh, whatever the clocks say.
 *   The next answer re-arms it, and on the journal's clock the read's own instant then judges it (`freshness.ts`).
 * - **A failed page read** changes nothing here: no answer, no advance — its age simply keeps growing.
 */
export interface ReadMemory {
  /** Whose reads these are: another account's reset it. */
  readonly accountId: string | null
  /** What identifies the last read seen: its `at` on the journal, the answer itself on a played clock. */
  readonly token: unknown
  /** `performance.now()` when the page saw it advance; NaN before any, and once forgotten until the next answer. */
  readonly seenAtPerf: number
  /** The guard's instant of the last read this visit saw — said beside «متاتریدر جواب نمی‌دهد». */
  readonly lastAnswerAt: string | null
}

export const NO_MEMORY: ReadMemory = { accountId: null, token: undefined, seenAtPerf: Number.NaN, lastAnswerAt: null }

/** More than this between the two clocks' progress, and the page slept or its clock was set: forget. */
export const DRIFT_MS = 2_000

/** A watching answer for `accountId`: `token` identifies its read, `at` is its instant, `perfNow` when the page has it. */
export function answered(memory: ReadMemory, accountId: string, token: unknown, at: string, perfNow: number): ReadMemory {
  if (memory.accountId !== accountId) return { accountId, token, seenAtPerf: perfNow, lastAnswerAt: at }
  if (Number.isNaN(memory.seenAtPerf) || token !== memory.token) return { accountId, token, seenAtPerf: perfNow, lastAnswerAt: at }
  return memory
}

/** Forgotten (waking, a return to the page, a drift): the read in hand no longer counts as seen. */
export function forgotten(memory: ReadMemory): ReadMemory {
  return Number.isNaN(memory.seenAtPerf) ? memory : { ...memory, seenAtPerf: Number.NaN }
}

/** The page's monotonic age of the read — NaN before any, and while forgotten. */
export function sinceAdvance(memory: ReadMemory, perfNow: number): number {
  return perfNow - memory.seenAtPerf
}

/**
 * Whether the wall clock moved apart from the monotonic one since the last step: `offset` is `Date.now()` less
 * `performance.now()`, which stays put while both run. Only on the journal's clock — a played one runs at its own speed.
 */
export function drifted(lastOffsetMs: number, offsetMs: number): boolean {
  return Math.abs(offsetMs - lastOffsetMs) > DRIFT_MS
}
