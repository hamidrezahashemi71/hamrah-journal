import { DAY_SECONDS } from '../broker-day.ts'
import type { OrderPairs } from '../pyramids.ts'
import { sideOfDeal, type BalanceDeal, type Deal } from '../schemas/deal.ts'
import { closedHistory } from './day-figures.ts'
import { positionSubject, type ClosedHistory, type GuardFacts } from './facts.ts'

/**
 * **One read of the account's deals, split at the broker's midnight** (5L-A). Pure.
 *
 * Everything stamped before `dayStartUnix` is history, and only its closed P/L and peak are kept; everything in
 * `[dayStartUnix, dayStartUnix + 1 day)` is today's. The stamps are the broker's own, so the boundary needs no offset
 * — and a loss closed a second before midnight is yesterday's, exactly as the broker's own daily statement has it.
 *
 * One thing of yesterday's is handed on whole: the closings of the 24 hours before midnight, the longest revenge window
 * he may set (`revenge_minutes` ≤ 1440). R5 alone reads them; they are in no figure of today's.
 *
 * And one more, for a position held across the midnight: the opening deals, older than today, of the positions
 * `openTickets` names as still open. The budget reads the commission they paid (`budget.ts`); no figure of today's does.
 *
 * And every older deal on a symbol with a position open now (5L-B2), for the pyramids alone: a held leg is numbered by
 * its whole pyramid — the legs that closed yesterday too — as the day sync, which reads every deal, numbers its card.
 *
 * And whether the read holds anything at all before the midnight (TERM-1 item 00, D-829): an account whose first deposit
 * is today's had no money when the day began, and its day is judged from its opening balance (`day-figures.ts`).
 */
export function splitDay(
  read: { readonly deals: readonly Deal[]; readonly balance_deals: readonly BalanceDeal[]; readonly pairs?: OrderPairs },
  dayStartUnix: number,
  openTickets: ReadonlySet<string> = new Set(),
): { readonly history: ClosedHistory; readonly today: NonNullable<GuardFacts['today']> } {
  const inDay = (stamp: number): boolean => stamp >= dayStartUnix && stamp < dayStartUnix + DAY_SECONDS
  const ordered = [...read.deals].sort((a, b) => a.broker_time_unix - b.broker_time_unix || a.ticket.localeCompare(b.ticket))
  const openSymbols = new Set(ordered.filter((deal) => openTickets.has(positionSubject(deal.position_id))).map((deal) => deal.symbol))
  return {
    history: closedHistory(ordered.filter((deal) => deal.broker_time_unix < dayStartUnix)),
    today: {
      deals: ordered.filter((deal) => inDay(deal.broker_time_unix)),
      balanceDeals: read.balance_deals.filter((row) => inDay(row.broker_time_unix)),
      closingsBefore: ordered.filter((deal) =>
        deal.broker_time_unix >= dayStartUnix - DAY_SECONDS && deal.broker_time_unix < dayStartUnix && sideOfDeal(deal.entry) === 'closing'),
      openingsBefore: ordered.filter((deal) =>
        deal.broker_time_unix < dayStartUnix && sideOfDeal(deal.entry) === 'opening' && openTickets.has(positionSubject(deal.position_id))),
      dealsBefore: ordered.filter((deal) => deal.broker_time_unix < dayStartUnix && openSymbols.has(deal.symbol)),
      anythingBefore: ordered.some((deal) => deal.broker_time_unix < dayStartUnix) || read.balance_deals.some((row) => row.broker_time_unix < dayStartUnix),
      ...(read.pairs === undefined ? {} : { pairs: read.pairs }),
    },
  }
}
