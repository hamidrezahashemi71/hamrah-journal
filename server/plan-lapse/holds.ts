/**
 * **A plan he has open in front of him is never closed under him** (UX-11 item 14 (iv), his brief of 2026-11-19;
 * UX-11A2, D-1037) — the card's edit form or its send dialog pings while it is open (`POST /api/plan-lapse/:id/hold`),
 * and the lapse pass asks here before it judges a plan.
 *
 * - **In memory, never stored**: a hold is a moment of his screen, not a fact of the journal. It lives `HOLD_MS` after
 *   the last ping — two and a half minutes: a tab hidden behind his chart has its timers woken at most once a minute
 *   (Chrome's and Edge's throttling), so two of its pings fit with room (data-integrity-reviewer's M2) — and a dialog
 *   that closed stops holding within that.
 * - **A start knows no holds** — a ping from before it is gone — so for `START_MS` after this store is made every plan
 *   is held, the time it takes the next ping to come (a hidden tab's minute, with room — the open screen pings again
 *   within it, and its hold then runs as any): a restart never closes a plan he was editing (scope-warden kept this: a correctness failure otherwise). **A
 *   wake from sleep is a start too**: a gap in the pass's own asking far past its tick means the machine slept and no ping
 *   came meanwhile (M2's second part).
 * - **Real time, never the journal's clock**: the simulator's `Date` is the replay's and stands while paused; a hold is
 *   counted on the host's monotonic clock (`performance.now()`), which nothing moves.
 */
export const HOLD_MS = 150_000
/** How long after a start (or a wake) every plan is held: a hidden tab's minute between pings, with room. */
export const START_MS = 75_000
/** A gap in the pass's asking this long is a sleep, not a tick (its tick is five seconds). */
export const WAKE_GAP_MS = 30_000

export interface EditHolds {
  /** His ping: the plan is in front of him now. */
  touch(cardId: string): void
  /** Whether the pass must leave the plan alone now — held, or the store too young to know. */
  held(cardId: string): boolean
}

export function createEditHolds(nowMs: () => number = () => performance.now()): EditHolds {
  let startedAt = nowMs()
  let asked = startedAt
  const last = new Map<string, number>()
  return {
    touch(cardId) {
      const now = nowMs()
      // Only what can still hold: a ping for a plan the pass never asks about is not kept for the process's life (m4).
      for (const [id, at] of last) if (now - at >= HOLD_MS) last.delete(id)
      last.set(cardId, now)
    },
    held(cardId) {
      const now = nowMs()
      if (now - asked > WAKE_GAP_MS) startedAt = now // a wake: no ping can have come while it slept
      asked = now
      if (now - startedAt < START_MS) return true
      const at = last.get(cardId)
      if (at === undefined) return false
      if (now - at < HOLD_MS) return true
      last.delete(cardId)
      return false
    },
  }
}
