import type { Evaluation } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import type { DayGate } from '../../shared/live-guard/status.ts'
import type { OrdersRead } from '../../shared/schemas/day-order.ts'
import type { Deal } from '../../shared/schemas/deal.ts'

/**
 * **One judging of one account, handed on whole** (EXEC-1, D-709) — the facts the guard read, what it made of them, and
 * the deals of the read. The executor's send gates (S3–S6, S8) and E-6 read the day from the latest one,
 * so a send is judged on exactly the figures the strip shows (D-388: MetaTrader's own, never a card's).
 */
export interface JudgedDay {
  readonly accountId: string
  readonly facts: GuardFacts
  readonly evaluation: Evaluation
  /** Every deal of the read, oldest first — the commissions a plan's exit cost is reserved from (`send-gates.ts`). */
  readonly deals: readonly Deal[]
  /**
   * **When `deals` was read** — the moment the deals cache asked MetaTrader for it (`deals-cache.ts`), never the
   * judging's: the read is kept until something happens, so it may be much older than `atMs` (DEALS-1, D-1048) — and
   * never stamped at or before an end it followed (a clock that stands). What "a read made after this order's end"
   * compares — S7, the lapse rule, a change of conditions. **Null when `deals` is no read at all** (UX-11 item 14,
   * data-integrity-reviewer's M1): a read that failed hands on an empty list, which must never be taken for "no deal
   * names this order"; and the executor makes it null for its readers once an order has ended since (`answering`).
   */
  readonly dealsAtMs: number | null
  /** The executor's ended orders the read followed (`endsKeyOf`); always set by the guard, null with no read. */
  readonly dealsEnds?: string | null
  /**
   * **The same read's orders, whose they are, and their wholeness** (EXEC-SENT-1, D-1102, D-1104) — what the executor judges
   * its own mark on. Null when `deals` is no read. Always set by the guard; absent only from a judging made by hand (a
   * test's), where the rules read "no mark fields" and S7 keeps DEALS-1's rule for a decision (N4).
   */
  readonly ordersRead?: OrdersRead | null
  /** The judging's own moment — how fresh the day's figures are (`JUDGED_FRESH_MS`), never how fresh its deals are. */
  readonly atMs: number
}

/**
 * **An account's ended executor orders, as the ledger holds them** (DEALS-1, D-1048): a count that rises by every end —
 * and, since EXEC-SENT-1, by every decision about a doubt, so it only rises until a restore replaces the rows whole — and when
 * the latest ended (ms; null with none). A deals read is asked again after each, and records which it followed — on any clock, a count orders what a
 * standing clock's stamps cannot. Lent by the executor (`executorJudgings`); core names no module.
 */
export interface EndsMark {
  readonly count: number
  readonly latestMs: number | null
  /**
   * How many moments have come at which a read is needed though nothing changed (EXEC-SENT-1, D-1104) — a count that only
   * rises: the deals are read again when it has risen, once. No end (`endsKeyOf` leaves it out): the read kept before it
   * still answers for every end it followed, so S7, the lapse rule and a change of conditions read on.
   */
  readonly due?: number
}

export const endsKeyOf = (mark: EndsMark | null): string => (mark === null ? '' : `${String(mark.count)}|${String(mark.latestMs)}`)

/** A guard with no executor beside it (a test of the guard alone): no end ever forces a read. */
export const NO_ENDS = (): EndsMark | null => null

/** A guard with no executor beside it (a test of the guard alone): no E-6 reading, so the status says no stop (D-1147). */
export const NO_DAY_GATE = (): DayGate | null => null
