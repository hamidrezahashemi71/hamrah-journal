/**
 * **Never during the seconds of order entry** (SMB7 item 2; the owner's override, 2026-11-02; UI_DESIGN_SYSTEM S5) — when
 * the rotation's window must wait, pure.
 *
 * What the journal can know, and all it claims: (1) its own page says a dialog is open — every order he enters here is
 * one (the plan form, «ارسال», the calculator) — renewed while it stays open and lapsing if the page goes quiet; (2) a
 * minute's quiet after that dialog closes; (3) a minute's quiet after the count of open positions changes — an order
 * filled or closed in MetaTrader. It cannot see MetaTrader's own order window; the tip's window never takes the focus,
 * so a keystroke typed there always lands there (D-row). A tip that comes due while held waits; it is never dropped.
 */
export const BUSY_RENEW_MS = 20_000
export const BUSY_LAPSE_MS = 30_000
export const QUIET_AFTER_MS = 60_000

/** The instant the page's "busy" holds the window until, after one report from it. */
export function busyUntilAfter(report: { readonly busy: boolean }, wasBusy: boolean, previousUntilMs: number | null, nowMs: number): number | null {
  if (report.busy) return nowMs + BUSY_LAPSE_MS
  return wasBusy ? nowMs + QUIET_AFTER_MS : previousUntilMs
}

export interface HoldFacts {
  readonly busyUntilMs: number | null
  /** When the count of open positions last changed — null: not seen to change in this run. */
  readonly positionsChangedAtMs: number | null
}

export function rotationHeld(facts: HoldFacts, nowMs: number): boolean {
  return (facts.busyUntilMs !== null && nowMs < facts.busyUntilMs) || (facts.positionsChangedAtMs !== null && nowMs < facts.positionsChangedAtMs + QUIET_AFTER_MS)
}
