import { journalRetryOf, type JournalReason } from '../../shared/executor/cancel-retry.ts'
import type { ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import { listAwaitingAnswers } from '../repository/executor-orders.ts'
import { retryJournalCancel, type CancelDeps } from './cancel.ts'

/**
 * **The journal's own refused cancels, tried again — the pass's fourth step** (EXEC-CANCEL-2, D-1100; moved out of `pass.ts`
 * at the plan's ~200-line mark). Over a fresh read of the live orders (the tick's first snapshot is stale — the plan
 * reviewer's minor 10), each order whose next try is due (`journalRetryOf`) is written again with the reason that holds now
 * (`reasonNowOf`, the pass's own judging); no reason, no try (Q2 = A). Each order in its own try: one that throws is reported
 * and the rest still go. The pass calls it only with a token set, in its tick — no timer of its own.
 */
export function retryRefused(deps: CancelDeps, reasonNowOf: (order: ExecutorOrder) => JournalReason | null, instant: Date, report: (cause: unknown) => void): void {
  for (const order of listAwaitingAnswers(deps.db)) {
    try {
      const next = journalRetryOf(order, instant.getTime())
      if (next.step !== 'due') continue
      const reason = reasonNowOf(order)
      if (reason !== null) retryJournalCancel(deps, order, next, reason)
    } catch (cause: unknown) {
      report(cause)
    }
  }
}
