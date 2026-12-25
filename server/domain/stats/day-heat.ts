import type { DayHeat, HeatDay } from '../../../shared/schemas/day-heat.ts'
import { closedOf } from './cells.ts'
import { dailyOf } from './daily.ts'
import { resultsOfDay } from './day-results.ts'
import { winLossOf } from './expectancy.ts'
import { winRateOf } from './outcomes.ts'
import { dayRows, tradeRows, whoOf, type DayRow, type Table, type TradeRow, type Who } from './rows.ts'

export interface DayHeatScope {
  readonly account: Omit<Who, 'actor'>
  readonly from: string
  readonly to: string
}

/**
 * **«نقشهٔ عملکرد» — every day of a range, counted as «کارنامهٔ روز» counts one** (HEATMAP-1, D-1232; his ruling of
 * 2026-12-25: a day's colour is its result as a percent of that day's start balance). Never a second way of counting: each
 * day is `resultsOfDay`'s answer cut to a cell, and the range's sums are «آمار»'s — `closedOf`, `winLossOf`, `winRateOf`,
 * and `dailyOf`'s running net at its last day — so the same range in «آمار» says the same figures.
 */
export function dayHeatOf(tables: readonly Table[], scope: DayHeatScope): DayHeat {
  const { from, to } = scope
  const { currency } = whoOf(tables, scope.account)
  const inRange = (day: string): boolean => day >= from && day <= to
  const trades = tradeRows(tables).filter((trade) => inRange(trade.journal_day))
  const rows = dayRows(tables).filter((row) => inRange(row.journal_day)).sort((a, b) => (a.journal_day < b.journal_day ? -1 : 1))
  const byDay = new Map<string, TradeRow[]>()
  for (const trade of trades) byDay.set(trade.journal_day, [...(byDay.get(trade.journal_day) ?? []), trade])
  const days = rows.map((row) => heatDayOf(row, byDay.get(row.journal_day) ?? [], currency))
  const closed = closedOf(trades)
  const { wins, losses } = winLossOf(closed.map((trade) => trade.figure))
  return {
    from,
    to,
    currency,
    days,
    totals: {
      trades_n: trades.length,
      wins_n: wins.n,
      losses_n: losses.n,
      win_rate: winRateOf(closed),
      net_minor: closed.length === 0 ? null : (dailyOf(rows).at(-1)?.cumulative.net_minor ?? null),
    },
    best: edgeOf(days, 1),
    worst: edgeOf(days, -1),
  }
}

function heatDayOf(row: DayRow, trades: readonly TradeRow[], currency: string): HeatDay {
  const { day, trades: counted, closed, balance } = resultsOfDay({ day: row.journal_day, currency, trades, row })
  return {
    day,
    trades_n: counted.n,
    wins_n: closed.wins.n,
    losses_n: closed.losses.n,
    net_minor: closed.net?.net_minor ?? null,
    start_minor: row.balance_start_minor,
    pnl_minor: row.pnl_day_minor,
    pnl_bp: balance?.pnl_bp ?? null,
  }
}

/**
 * The best (`side` 1) or the worst (−1) day by its percent — compared exactly, never by its rounded basis points (two days
 * 0.004 % apart are not equal, and a win under 0.005 % is still the best of a range that has no other); the earliest of
 * equals, and only on that side of zero.
 */
function edgeOf(days: readonly HeatDay[], side: 1 | -1): DayHeat['best'] {
  let edge: (HeatDay & { readonly bp: number }) | null = null
  for (const day of days) {
    if (day.pnl_bp === null || day.pnl_minor * side <= 0) continue
    if (edge === null || further(day, edge)) edge = { ...day, bp: day.pnl_bp }
  }
  return edge === null ? null : { day: edge.day, pnl_bp: edge.bp }
}

/** |a's P/L| ÷ a's start > |b's P/L| ÷ b's start, cross-multiplied in whole numbers: both starts are above zero here. */
const further = (a: HeatDay, b: HeatDay): boolean =>
  BigInt(Math.abs(a.pnl_minor)) * BigInt(b.start_minor) > BigInt(Math.abs(b.pnl_minor)) * BigInt(a.start_minor)
