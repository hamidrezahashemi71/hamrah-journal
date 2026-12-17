import type { PendingRead } from '../live-guard/exposure.ts'
import type { Direction } from '../schemas/primitives.ts'

/**
 * **What is already waiting, as the send gates are handed it** (RISK-FRAME-1 session 2, D-1209; the plan's §1.4, §2.5) — the
 * terminal's own list read at the press (`exposure.ts`), and the two things only the journal knows beside it: the executor's
 * orders sent and not yet answered (no ticket yet, so in no snapshot), and this plan's own tickets, never counted.
 */
export interface PendingFacts {
  readonly read: PendingRead
  /** Another plan's executor order still SENT in its window (`isLiveAt`) — counted at its ledger `risk_minor`, by its plan's symbol and side. */
  readonly unanswered: readonly Unanswered[]
  /** Every `ORDER:` ticket this plan's own orders ever had, a replace's old one included: S7 says them, S5/S4/S10 never count them. */
  readonly own_tickets: readonly string[]
}

export interface Unanswered {
  readonly id: string
  /** Its plan's symbol and side; null only if the plan's row is gone — then it counts on every symbol, and matches every side. */
  readonly symbol: string | null
  readonly direction: Direction | null
  /** What it risks with its exit cost, as written at its send (`planRiskMinor`, migration 0044). */
  readonly risk_minor: number
}

/** The plan form's moment (PLAN-2, D-765): no snapshot is read on every edit, and its rows say so (row 17). */
export const NOT_ASKED: PendingFacts = { read: { state: 'not-asked' }, unanswered: [], own_tickets: [] }
