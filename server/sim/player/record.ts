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
 *
 * **Only what this twin placed** (data-integrity-reviewer, SIM-4b): the book belongs to the replay's start, not to a
 * twin — a twin made after another was deleted would otherwise take the old one's deals as its own. So the answer is cut
 * to the positions and orders of its own plays' tickets before the engine reads it.
 */
export interface TwinRecording {
  readonly db: Db
  readonly twin: Account
  readonly deals: DealsSnapshot
  /** The order tickets this twin placed (`listOrderTicketsOf`). */
  readonly own: ReadonlySet<number>
  /** The broker seconds the step covered, both inclusive. */
  readonly from: number
  readonly to: number
  readonly now: Date
  readonly newId: () => string
  readonly report: (cause: unknown) => void
}

const DAY = 86_400

/** The answer cut to one twin's own: each deal of a position it opened, each order it placed or that closed its position. */
export function ownDeals(deals: DealsSnapshot, own: ReadonlySet<number>): DealsSnapshot {
  const ticketOf = (ticket: string): number => Number(ticket.slice(ticket.indexOf(':') + 1))
  return {
    ...deals,
    deals: deals.deals.filter((deal) => own.has(deal.position_id)),
    orders: deals.orders.filter((order) => own.has(ticketOf(order.ticket)) || (order.position_id !== null && own.has(order.position_id))),
  }
}

export function recordTwin({ db, twin, deals, own, from, to, now, newId, report }: TwinRecording): number {
  let written = 0
  const snapshot = ownDeals(deals, own)
  for (let day = from - (from % DAY); day <= to; day += DAY) {
    const recorded = autoRecord({ db, account: twin, snapshot, brokerDay: brokerDayOfUnix(day), recorder: null, now, newId, closeEnded: true })
    written += recorded.written.length
    for (const alert of recorded.unrecorded) report(new Error(`[player] a deal of the twin's ${brokerDayOfUnix(day)} was not recorded: ${alert.subject} ${JSON.stringify(alert.measured)}`))
  }
  return written
}
