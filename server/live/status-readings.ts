import { ceilingsOf, type Ceilings } from '../../shared/live-guard/ceiling.ts'
import type { Evaluation } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import type { DayGate } from '../../shared/live-guard/status.ts'
import { brokerWeekStart } from '../../shared/live-guard/week-kill.ts'
import type { Db } from '../db/connection.ts'
import { listClosedTradesSince } from '../repository/ceiling-trades.ts'
import { listUnendedOrders } from '../repository/executor-orders.ts'

/**
 * **What a look reads for its status alone, after the judging** — moved out of `tick.ts` when SIZE-CEIL-1 needed its lines
 * (D-1253): E-6's reading of the day, as it was (D-1147), and the ceilings of a new plan's risk. Neither judges anything.
 *
 * **One that throws is reported and said as not known** — its field is left out and the status still stands: a figure of the
 * page's must never stop the guard.
 */
export interface StatusReadings {
  readonly dayGate: DayGate | null | undefined
  readonly ceilings: Ceilings | undefined
}

export interface StatusReadingsDeps {
  readonly db: Db
  readonly dayGateOf: (accountId: string, now: Date) => DayGate | null
  readonly report?: (cause: unknown) => void
}

export function statusReadings(deps: StatusReadingsDeps, accountId: string, now: Date, facts: GuardFacts, evaluation: Evaluation): StatusReadings {
  const orNotKnown = <T>(read: () => T): T | undefined => {
    try {
      return read()
    } catch (cause: unknown) {
      ;(deps.report ?? console.error)(cause)
      return undefined
    }
  }
  return {
    dayGate: orNotKnown(() => deps.dayGateOf(accountId, now)),
    ceilings: orNotKnown(() => ceilingsOf({
      facts, figures: evaluation.figures, drawdown: evaluation.drawdown,
      closed: listClosedTradesSince(deps.db, accountId, brokerWeekStart(facts.dayStartUnix), facts.instruments),
      orders: listUnendedOrders(deps.db, accountId),
    })),
  }
}
