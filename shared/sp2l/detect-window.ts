/**
 * **When SIG-A's detector reads, broker clock** (D-856; moved here from `server/signals/pass.ts` by WATCH-1, D-955, so
 * the day's watch verdict and the pass count the same minutes — one source, unchanged values).
 *
 * The signal bars are 10:30 … 15:10 (`SP2L_RULES`); 10:32 is when the first one's key bar has closed, and 15:13 gives
 * the last one's key a minute to spare (scope-warden's cut from 15:30). Both ends inclusive — minutes of the broker day.
 */
export const DETECT_FROM_MINUTE = 10 * 60 + 32
export const DETECT_TO_MINUTE = 15 * 60 + 13

/** **How many minutes the detector reads in a whole day: 282** — WATCH-1's «کامل» needs every one (the owner's R2). */
export const DETECT_MINUTES = DETECT_TO_MINUTE - DETECT_FROM_MINUTE + 1
