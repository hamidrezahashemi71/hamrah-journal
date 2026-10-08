import { formatMinor, netMinor } from '../../shared/money.ts'
import type { RbAccount, RbBalanceCard, RbCostCard, RbFacts } from '../repository/rb-check.ts'

/**
 * **D-312's check, as a report** (day 23B-1b). Pure: the facts in, the report out.
 *
 * R-b counts a `#trade`'s own commission and swap in the balance. If he ever typed a `#result` whose amount already
 * took that commission off — MetaTrader's position net, say — the commission would be counted twice once R-b lands.
 * Only he can tell, by reading the result beside the trade, so this lists every trade that carries a cost beside the
 * results filed on the same day, and what the balance would do. It decides nothing.
 */

export interface RbTradeLine {
  trade: RbCostCard
  /** The results on the same account and day — the ones that could already hold this trade's commission. */
  sameDay: RbBalanceCard[]
}

export interface RbAccountReport {
  account: RbAccount
  trades: RbTradeLine[]
  balanceNow_minor: number
  balanceUnderRb_minor: number
}

/** A trade's recorded costs. A cost nobody recorded is left out, never read as zero. */
function costsOf(card: RbCostCard): number[] {
  return [card.commission_minor, card.swap_minor].flatMap((minor) => (minor === null ? [] : [minor]))
}

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

export function rbReport(facts: RbFacts): RbAccountReport[] {
  return facts.accounts.map((account) => {
    const results = facts.balanceCards.filter((card) => card.account_id === account.id)
    const trades = facts.costCards.filter((card) => card.account_id === account.id)
    const balanceNow_minor = account.initial_balance_minor + sum(results.map(netMinor))
    return {
      account,
      trades: trades.map((trade) => ({ trade, sameDay: results.filter((result) => result.day === trade.day) })),
      balanceNow_minor,
      balanceUnderRb_minor: balanceNow_minor + sum(trades.flatMap(costsOf)),
    }
  })
}

const clock = (instant: string): string => instant.slice(11, 16)
const money = (minor: number | null, currency: string): string =>
  minor === null ? 'not recorded' : `${formatMinor(minor)} ${currency}`

/** The report as the lines he reads in the terminal, in English (it is a one-off check, not the app's UI). */
export function formatRbReport(reports: readonly RbAccountReport[]): string[] {
  const lines: string[] = []
  for (const { account, trades, balanceNow_minor, balanceUnderRb_minor } of reports) {
    const { currency } = account
    lines.push('', `Account: ${account.name}`)
    if (trades.length === 0) {
      lines.push('  No #trade carries a commission or swap — R-b changes nothing here.')
    }
    for (const { trade, sameDay } of trades) {
      lines.push(
        `  #trade ${trade.day} ${clock(trade.occurred_at)}  ${trade.symbol ?? '-'}  ${trade.mt5_ticket ?? 'typed'}` +
          `  commission ${money(trade.commission_minor, currency)}  swap ${money(trade.swap_minor, currency)}`,
      )
      if (sameDay.length === 0) lines.push('      no #result on this day')
      for (const result of sameDay) {
        lines.push(
          `      #result ${clock(result.occurred_at)}  net ${money(netMinor(result), currency)}` +
            `  ${result.mt5_ticket ?? 'typed'}  "${result.body_start.replace(/\s+/g, ' ')}"`,
        )
      }
    }
    lines.push(
      `  Balance now (results only):  ${money(balanceNow_minor, currency)}`,
      `  Balance under R-b:           ${money(balanceUnderRb_minor, currency)}`,
      `  Difference:                  ${money(balanceUnderRb_minor - balanceNow_minor, currency)}`,
    )
  }
  return lines
}
