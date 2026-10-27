import { JUDGED_FRESH_MS, type SendFacts } from '../../shared/executor/send-gates.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import type { ExecutorDeps } from './service.ts'

/**
 * **What the day says, for any plan of the account** — the part of the facts that is not the plan, the send dialog's
 * and the plan form's alike (PLAN-2 item 3, D-765): one reading, so the two moments cannot read two different days.
 */
export function dayFactsOf(deps: ExecutorDeps, account: Account, judged: JudgedDay | null, instant: Date): Omit<SendFacts, 'plan' | 'live' | 'heartbeat' | 'login' | 'switchOn' | 'tokenSet'> {
  const today = headerCallDay(deps.db, account, instant)
  return {
    today,
    judged: judged === null ? null : { facts: judged.facts, evaluation: judged.evaluation, deals: judged.deals },
    accountRrMinHundredths: account.rr_min_hundredths,
    dayEnded: today !== null && getDayEnd(deps.db, account.id, today) !== null,
    commissionFallback: deps.commissionFallback ?? null,
  }
}

/** The guard's judging of the account, when it is its own and fresh — `JUDGED_FRESH_MS`; null otherwise. */
export function freshJudged(deps: ExecutorDeps, accountId: string, instant: Date): JudgedDay | null {
  const judged = deps.judgedOf(accountId)
  return judged !== null && judged.accountId === accountId && instant.getTime() - judged.atMs <= JUDGED_FRESH_MS ? judged : null
}
