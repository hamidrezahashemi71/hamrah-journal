/**
 * **When the waiting list opens by itself, and when it folds** (WAIT-1 item 3, D-789) — pure, stepped once per minute
 * by the box, so the rule is tested without a page. Display only: nothing here is written anywhere.
 *
 * - **Quiet** is: the guard watching this account says no position is open, no plan of his is pending, and a trading
 *   session is active. **Unknown is never quiet** — the guard off, absent, or an older server that does not say
 *   `open_positions` — so the box can never open over a position the page cannot see.
 * - Quiet for `IDLE_MINUTES` without a break, as this page saw it, opens the box **once**; it opens again only after
 *   the quiet has been broken and has lasted that long once more. A reload starts the minutes again: never early.
 * - **A position opening folds it**, once — the moment it is seen. His press on the rail still opens it.
 */
export const IDLE_MINUTES = 10

export interface IdleSignals {
  /** The guard's open positions on this account: null when it does not say (not watching, older server). */
  readonly openPositions: number | null
  /** Whether a plan of his is pending: null while not yet read. */
  readonly planPending: boolean | null
  readonly sessionActive: boolean
  readonly now: number
}

export interface IdleState {
  /** Since when it has been quiet, without a break; null while it is not. */
  readonly quietSince: number | null
  /** The box opened itself in this quiet stretch already. */
  readonly offered: boolean
  /** A position was open at the last step. */
  readonly positionOpen: boolean
}

export const IDLE_START: IdleState = { quietSince: null, offered: false, positionOpen: false }

export interface IdleStep {
  readonly state: IdleState
  /** Open the box now, with «وقت انتظار — بالاترین کار را بردار». */
  readonly expand: boolean
  /** Fold the box now: a position has just opened. */
  readonly fold: boolean
}

export function stepIdle(state: IdleState, signals: IdleSignals): IdleStep {
  const positionOpen = signals.openPositions !== null && signals.openPositions > 0
  const quiet = signals.openPositions === 0 && signals.planPending === false && signals.sessionActive
  const fold = positionOpen && !state.positionOpen
  if (!quiet) return { state: { quietSince: null, offered: false, positionOpen }, expand: false, fold }
  const quietSince = state.quietSince ?? signals.now
  const expand = !state.offered && signals.now - quietSince >= IDLE_MINUTES * 60_000
  return { state: { quietSince, offered: state.offered || expand, positionOpen }, expand, fold }
}
