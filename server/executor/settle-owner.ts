import { DEFINITE_REFUSALS } from '../../shared/executor/plan-orders.ts'
import { candidateOf, isDoubt, markSeen, settleVerdictOf, type SettleRequest } from '../../shared/executor/settle.ts'
import type { SettleSaid } from '../../shared/schemas/exec-settle.ts'
import { DOUBT_REFUSALS, type ExecutorOrder } from '../../shared/schemas/executor-order.ts'
import type { Db } from '../db/connection.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getExecutorOrder } from '../repository/executor-orders.ts'
import { settleFound, settleNotPlaced } from '../repository/executor-settles.ts'
import type { ExecFiles } from './exec-files.ts'
import { followChart } from './follow-chart.ts'
import { settleFactsOf, settleReadOf, settleRequestOf } from './settle-facts.ts'

/**
 * **His word on a send MetaTrader answered unclearly** (EXEC-SENT-1, D-1105; his ruling of 2026-11-25 14:37) — «در متاتریدر
 * نیست», or «در متاتریدر هست» with the order's number. It records what he says; it writes no file and reaches no MetaTrader.
 * Reached through the service's door, as the cancel half is (`cancel.ts`): the routes keep their one edge into the executor.
 *
 * **The journal's own latest read is judged first, whatever the age of its judging** (the plan's §2.5, R5;
 * data-integrity-reviewer B1): what MetaTrader showed is never overruled by a word.
 * - «نیست» while that read shows the order → the journal finds it, as its step would a moment later, and his word is not
 *   recorded (`settled`); while it shows the mark but nothing can be taken from it — another card's order (V7), two marks, a
 *   fill with no deal yet — nothing is recorded (`not-a-candidate`): "not there" is never kept beside a read that shows it.
 * - «هست» needs the order in that read (`candidateOf`): the request's symbol and side, nobody else's order — and what it
 *   became is what the read shows, never what he says of it.
 * - **A read stamped at or after this very moment refuses both** (D-1104's review): the deals cache stamps a read just after
 *   the latest end it followed, which a clock stepped back leaves ahead of now — and a decision standing before the read it
 *   was judged beside could be freed by that same read. The next read, or the clock, lets him press again.
 *
 * One synchronous step, nothing awaited — the loop's pass and the routes cannot interleave; each write is one transaction onto
 * exactly the state judged (`executor-settles.ts`). **A swap that changed nothing is not an error**: the row moved (`settled`,
 * R2), or another row holds that number (`not-a-candidate`). His decision asks by itself for the read that frees its plan
 * (`endsOf`) and for the ones that catch a late turn-up (`due-reads.ts`), as the journal's own does.
 */
export interface SettleOwnerDeps {
  readonly db: Db
  readonly files: ExecFiles
  readonly judgedOf: (accountId: string) => JudgedDay | null
  readonly now: () => Date
  readonly report?: (cause: unknown) => void
}

/** Nothing of his was recorded: no such order · no doubt any more · what he said is not what the journal's read shows. */
export interface SettleRefused {
  readonly refused: 'not-found' | 'settled' | 'not-a-candidate'
}

const refuse = (refused: SettleRefused['refused']): SettleRefused => ({ refused })

/** The row as a swap left it; or, where it changed nothing, why: the row moved meanwhile, or the number is another row's. */
function after(deps: SettleOwnerDeps, orderId: string, changed: boolean): ExecutorOrder | SettleRefused {
  const now = getExecutorOrder(deps.db, orderId)
  if (now === null) return refuse('not-found')
  return changed ? now : refuse(isDoubt(now) ? 'not-a-candidate' : 'settled')
}

export function settleByOwner(deps: SettleOwnerDeps, orderId: string, said: SettleSaid): ExecutorOrder | SettleRefused {
  const report = deps.report ?? console.error
  const row = getExecutorOrder(deps.db, orderId)
  if (row === null) return refuse('not-found')
  const from = DOUBT_REFUSALS.find((one) => one === row.refusal)
  if (!isDoubt(row) || from === undefined) return refuse('settled')
  const instant = deps.now()
  const judged = deps.judgedOf(row.account_id)
  const read = settleReadOf(judged)
  // A clock that stands before the order's own writing can date no decision (the table refuses it); before the read, none either.
  if (instant.getTime() < Date.parse(row.created_at) || (read !== null && read.atMs >= instant.getTime())) return refuse('not-a-candidate')
  const doubt = { id: row.id, n: row.last_ack_n, at: instant.toISOString(), from, definite: DEFINITE_REFUSALS }
  const readAt = read === null ? null : new Date(read.atMs).toISOString()

  if (said.said === 'PLACED') {
    let request: SettleRequest | null = null
    try {
      request = settleRequestOf(deps, row)
    } catch (cause: unknown) {
      report(cause) // a file that cannot be read names no symbol: nothing is a candidate
    }
    const found = candidateOf(row, said.ticket, read, settleFactsOf(deps, row, read, instant, request, said.ticket))
    if (found === null) return refuse('not-a-candidate')
    const changed = settleFound(deps.db, { ...doubt, ...found, readAt, by: 'OWNER' })
    if (changed) followChart(deps.db, row, found.status, report)
    return after(deps, row.id, changed)
  }

  // "Not placed" by absence is the journal's alone (V9): with no request's numbers this verdict can only be what the read SHOWS.
  const verdict = settleVerdictOf(row, read, settleFactsOf(deps, row, read, instant, null))
  if (verdict.verdict === 'found') {
    const changed = settleFound(deps.db, { ...doubt, ...verdict, readAt, by: 'JOURNAL' })
    if (changed) followChart(deps.db, row, verdict.status, report)
    const now = after(deps, row.id, changed)
    return 'refused' in now ? now : refuse('settled')
  }
  // A read set aside because an order ended since (`answering`) is looked at too: what it showed, MetaTrader had.
  if (markSeen(row, judged?.ordersRead ?? null)) return refuse('not-a-candidate')
  return after(deps, row.id, settleNotPlaced(deps.db, { ...doubt, readAt: null, by: 'OWNER' }))
}
