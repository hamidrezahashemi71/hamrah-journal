import { callsFor, currentContext } from '../../shared/day-context/alignment.ts'
import { crossCheckOf, prepTrendOf, type CrossCheck, type TrendOf } from '../../shared/prep/rules.ts'
import type { PrepRunRow } from '../../shared/schemas/prep.ts'
import type { ContextProposalRow } from '../../shared/schemas/signal.ts'
import type { Db } from '../db/connection.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { listReferenceDayContexts } from '../repository/day-contexts.ts'

/**
 * **What the journal holds beside a prep run, read for it** (PREP-1, D-940, D-941): SIG-A's 09:30 row of record for the
 * same day — **only when it read the same symbol** (D-859: a proposal from another instrument is never gold's) — the
 * cross-check against it, and the trend a level's plan follows (R2). Read on every look, stored nowhere: SIG-A's row may
 * land after the file, and his call may come at any time. **An adopted re-check is not his call here** (UX-10B, D-1019): a
 * level's plan follows the day's reference **on the run's symbol** (`callsFor`, D-1222), and on a day whose only call is a re-check the trend falls to the proposal.
 */
export interface PrepBeside {
  readonly record: ContextProposalRow | null
  readonly cross: CrossCheck
  readonly trend: TrendOf
}

export function prepBeside(db: Db, run: PrepRunRow): PrepBeside {
  const proposal = getContextProposal(db, run.account_id, run.broker_day)
  const record = proposal !== null && proposal.symbol === run.symbol ? proposal : null
  const call = currentContext(callsFor(listReferenceDayContexts(db, run.account_id, run.broker_day), run.symbol))?.context ?? null
  return {
    record,
    cross: crossCheckOf(record, run),
    trend: prepTrendOf(call, record?.label ?? null, run.label),
  }
}
