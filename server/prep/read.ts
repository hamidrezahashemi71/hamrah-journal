import { currentContext } from '../../shared/day-context/alignment.ts'
import { crossCheckOf, prepTrendOf, type CrossCheck, type TrendOf } from '../../shared/prep/rules.ts'
import type { PrepRunRow } from '../../shared/schemas/prep.ts'
import type { ContextProposalRow } from '../../shared/schemas/signal.ts'
import type { Db } from '../db/connection.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'

/**
 * **What the journal holds beside a prep run, read for it** (PREP-1, D-940, D-941): SIG-A's 09:30 row of record for the
 * same day — **only when it read the same symbol** (D-859: a proposal from another instrument is never gold's) — the
 * cross-check against it, and the trend a level's plan follows (R2). Read on every look, stored nowhere: SIG-A's row may
 * land after the file, and his call may come at any time.
 */
export interface PrepBeside {
  readonly record: ContextProposalRow | null
  readonly cross: CrossCheck
  readonly trend: TrendOf
  readonly called: boolean
}

export function prepBeside(db: Db, run: PrepRunRow): PrepBeside {
  const proposal = getContextProposal(db, run.account_id, run.broker_day)
  const record = proposal !== null && proposal.symbol === run.symbol ? proposal : null
  const call = currentContext(listDayContexts(db, run.account_id, run.broker_day))?.context ?? null
  return {
    record,
    cross: crossCheckOf(record, run),
    trend: prepTrendOf(call, record?.label ?? null, run.label),
    called: call !== null,
  }
}
