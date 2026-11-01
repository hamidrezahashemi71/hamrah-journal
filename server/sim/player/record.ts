import { brokerDayOfUnix } from '../../../shared/broker-day.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { DealsSnapshot } from '../../../shared/schemas/deal.ts'
import type { Db } from '../../db/connection.ts'
import { autoRecord } from '../../live/auto-record.ts'

/**
 * **The twin's #trade, #result and closures, from the player's deals — the day sync's own engine, confirmed by nobody**
 * (SIM-4). Not a second card-building path: `autoRecord` — the proposal (`proposeSync`), the plan (`planSync`) and
 * the one transaction (`applyDaySyncWrites`) his guard records his own deals with — over the replay's player book,
 * which answers in `/deals`' own shape (SIM-P1). The twin is bound to the player's login, so the binding is the sync's
 * own "matching", and the clock is measured from the answer's own samples (SIM-C14) as his is.
 *
 * - **A #trade «از پلن»** for each fill: its plan holds the order's `ORDER:` ticket, as a plan the executor placed does.
 * - **A #result** for each close — its stop, its target, or the 23:50 flat (SIM-P4).
 * - **A closure** for each order that expired unfilled (`closeEnded`, the one thing his guard's recording never does).
 *
 * Day by day, for every broker day the step crossed: a day's deals are written only on their own day, so a jump to
 * the next day records the one it passed. A row the engine could not write is said, never skipped silently.
 */
export interface TwinRecording {
  readonly db: Db
  readonly twin: Account
  readonly deals: DealsSnapshot
  /** The broker seconds the step covered, both inclusive. */
  readonly from: number
  readonly to: number
  readonly now: Date
  readonly newId: () => string
  readonly report: (cause: unknown) => void
}

const DAY = 86_400

export function recordTwin({ db, twin, deals, from, to, now, newId, report }: TwinRecording): number {
  let written = 0
  for (let day = from - (from % DAY); day <= to; day += DAY) {
    const recorded = autoRecord({ db, account: twin, snapshot: deals, brokerDay: brokerDayOfUnix(day), recorder: null, now, newId, closeEnded: true })
    written += recorded.written.length
    for (const alert of recorded.unrecorded) report(new Error(`[player] a deal of the twin's ${brokerDayOfUnix(day)} was not recorded: ${alert.subject} ${JSON.stringify(alert.measured)}`))
  }
  return written
}
