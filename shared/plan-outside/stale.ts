/**
 * **How old the market read behind an outside plan was, when the journal first read the plan** (SCAN-2, R4, D-1266) — pure.
 *
 * One clock at both ends: the journal's broker time now, less `read_written_broker`, a stamp the journal itself wrote into its
 * market snapshot. The chat's own clock never enters. **An age only warns**: nothing is refused for it, anywhere.
 *
 * Core, not the `scan` module's: the plan form says it, and core imports no module (MOD-0).
 */
export const STALE_AFTER_SECONDS = 300

/** A stamp this far ahead of the journal's clock is not a read of this market a moment ago: its age is not known. */
const AHEAD_SECONDS = 60

/** Whole minutes since the read; null when it is not known. A stamp a few seconds ahead is "0 minutes ago". */
export function ageMinutes(ageSeconds: number | null): number | null {
  if (ageSeconds === null || ageSeconds < -AHEAD_SECONDS) return null
  return Math.max(0, Math.floor(ageSeconds / 60))
}

/** Older than the limit. Exactly at it is not older; an unknown age is not said to be stale — it is said to be unknown. */
export const isStale = (ageSeconds: number | null): boolean => ageSeconds !== null && ageSeconds > STALE_AFTER_SECONDS
