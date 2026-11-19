import type { Evaluation } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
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
   * Whether `deals` is a read at all (UX-11 item 14, data-integrity-reviewer's M1): a read that failed hands on an empty
   * list, which must never be taken for "no deal names this order". Absent is not known.
   */
  readonly dealsRead?: boolean
  readonly atMs: number
}
