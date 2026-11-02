import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { cellsOf, listsOf, mistakesOf, type ClosedTrade } from './cells.ts'
import { afterPeakDays, equityPoints } from './equity.ts'
import { executionOf } from './execution.ts'
import { inCloseOrder, losingStreakOf, maxDrawdownOf, profitFactorOf, worstDayOf } from './figures.ts'
import { dayRows, planRows, tradeRows, whoOf, type PlanRow, type Table, type Who } from './rows.ts'

export interface StatsScope {
  readonly account: Omit<Who, 'actor'>
  readonly from: string
  readonly to: string
}

const HYPO = { TARGET: 'target', STOP: 'stop', NEITHER: 'neither', AMBIGUOUS: 'ambiguous' } as const

/** **The missed setups** — plans he marked «از دست رفت», and what GREEN-3's walk of their day says they would have done. */
export function missedOf(plans: readonly PlanRow[]): StatsReport['missed'] {
  const missed = plans.filter((plan) => plan.missed_at !== null)
  const counted = { n: missed.length, target: 0, stop: 0, neither: 0, ambiguous: 0, unread: 0 }
  for (const plan of missed) {
    const key = plan.hypo_outcome === null ? undefined : HYPO[plan.hypo_outcome as keyof typeof HYPO]
    counted[key ?? 'unread'] += 1
  }
  return counted
}

/**
 * **The statistics page's report, from ANALYTICS-1's datasets alone** (STATS-1A, D-893 … D-897) — the same tables the
 * export writes, as header and cells, so a parse of the CSVs gives the same report. `tables` reach back to the
 * account's first day: a peak, a carried position and "the previous day" need what came before the range; every
 * figure is then of the range's own trades and days (by the journal day a card is filed under, as the export's range).
 */
export function statsOf(tables: readonly Table[], scope: StatsScope): StatsReport {
  const { from, to } = scope
  const who = whoOf(tables, scope.account)
  const inRange = (day: string): boolean => day >= from && day <= to
  const trades = tradeRows(tables)
  const days = dayRows(tables).sort((a, b) => (a.journal_day < b.journal_day ? -1 : 1))
  const rangeTrades = trades.filter((trade) => inRange(trade.journal_day))
  const closed: ClosedTrade[] = rangeTrades.flatMap((trade) =>
    trade.closed && trade.net_minor !== null ? [{ ...trade, figure: { net_minor: trade.net_minor, r_hundredths: trade.r_hundredths } }] : [])
  const ordered = inCloseOrder(closed)
  const rangeDays = days.filter((day) => inRange(day.journal_day))
  return {
    ...who,
    from,
    to,
    closed_n: closed.length,
    open_n: rangeTrades.length - closed.length,
    execution: executionOf(rangeTrades),
    ...listsOf(cellsOf(closed, afterPeakDays(days))),
    mistakes: mistakesOf(closed),
    equity: {
      points: equityPoints(days, trades, from, to),
      profit_factor: profitFactorOf(closed),
      max_drawdown: maxDrawdownOf(ordered, rangeDays[0]?.balance_start_minor ?? null),
      losing_streak: losingStreakOf(ordered),
      worst_day: worstDayOf(rangeDays),
    },
    missed: missedOf(planRows(tables).filter((plan) => inRange(plan.journal_day))),
  }
}
