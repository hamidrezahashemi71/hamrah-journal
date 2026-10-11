import { DAY_SECONDS } from '../broker-day.ts'
import type { Measured } from '../schemas/alert-event.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'
import { dealMoneyMinor } from './day-figures.ts'
import type { Alert } from './facts.ts'

/**
 * **R18 — the broker day that has just ended, in one line** (5L-B; spec §3 L-B: "net result, alerts fired, trades
 * without a note"). Pure.
 *
 * Fired by the first tick after the broker's midnight, about the day before — the owner's ruling of 2026-10-11 —
 * and stored under that day, so it stands on that day's tab. Level 1: the day view alone, no phone and no toast at
 * half past midnight.
 *
 *   net_minor         Σ over the ended day's deals of profit + commission + swap + fee — MetaTrader's own figures
 *   alerts            the alerts stored for that broker day, this one not among them
 *   without_reason    the positions opened that day whose `#trade` holds no reason; one the journal has no `#trade`
 *                     for is not counted
 *
 * A day with no deal gets no line: every day the budget is set begins with its own alert (R15), and a line saying only
 * that would be one on every day he did not trade.
 */
/** The deals of the broker day that ended at `dayStartUnix`, oldest first as they were handed in. */
export function dealsOfEndedDay(deals: readonly Deal[], dayStartUnix: number): Deal[] {
  return deals.filter((deal) => deal.broker_time_unix >= dayStartUnix - DAY_SECONDS && deal.broker_time_unix < dayStartUnix)
}

export function daySummary(input: {
  /** The ended day's deals (`dealsOfEndedDay`). */
  readonly deals: readonly Deal[]
  /** How many alerts that broker day holds, the summary's own left out. */
  readonly alerts: number
  /** Per opening deal ticket of that day, whether its `#trade` has a reason; a ticket no `#trade` holds is absent. */
  readonly reasons: ReadonlyMap<string, boolean>
}): Alert | null {
  if (input.deals.length === 0) return null
  const opened = input.deals.filter((deal) => sideOfDeal(deal.entry) === 'opening')
  const measured: Measured = {
    net_minor: input.deals.reduce((sum, deal) => sum + dealMoneyMinor(deal), 0),
    alerts: input.alerts,
    trades: new Set(opened.map((deal) => deal.position_id)).size,
    without_reason: opened.filter((deal) => input.reasons.get(deal.ticket) === false).length,
  }
  return { rule: 'R18', level: 1, subject: '', step: 0, measured }
}
