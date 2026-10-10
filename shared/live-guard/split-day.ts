import { DAY_SECONDS } from '../broker-day.ts'
import { sideOfDeal, type BalanceDeal, type Deal } from '../schemas/deal.ts'
import { closedHistory } from './day-figures.ts'
import type { ClosedHistory, GuardFacts } from './facts.ts'

/**
 * **One read of the account's deals, split at the broker's midnight** (5L-A). Pure.
 *
 * Everything stamped before `dayStartUnix` is history, and only its closed P/L and peak are kept; everything in
 * `[dayStartUnix, dayStartUnix + 1 day)` is today's. The stamps are the broker's own, so the boundary needs no offset
 * — and a loss closed a second before midnight is yesterday's, exactly as the broker's own daily statement has it.
 *
 * One thing of yesterday's is handed on whole: the closings of the 24 hours before midnight, the longest revenge window
 * he may set (`revenge_minutes` ≤ 1440). R5 alone reads them; they are in no figure of today's.
 */
export function splitDay(
  read: { readonly deals: readonly Deal[]; readonly balance_deals: readonly BalanceDeal[] },
  dayStartUnix: number,
): { readonly history: ClosedHistory; readonly today: NonNullable<GuardFacts['today']> } {
  const inDay = (stamp: number): boolean => stamp >= dayStartUnix && stamp < dayStartUnix + DAY_SECONDS
  const ordered = [...read.deals].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))
  return {
    history: closedHistory(ordered.filter((deal) => deal.broker_time_unix < dayStartUnix)),
    today: {
      deals: ordered.filter((deal) => inDay(deal.broker_time_unix)),
      balanceDeals: read.balance_deals.filter((row) => inDay(row.broker_time_unix)),
      closingsBefore: ordered.filter((deal) =>
        deal.broker_time_unix >= dayStartUnix - DAY_SECONDS && deal.broker_time_unix < dayStartUnix && sideOfDeal(deal.entry) === 'closing'),
    },
  }
}
