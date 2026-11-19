import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { ROLLING_WINDOWS } from '../../../shared/schemas/stats-expectancy.ts'
import { breakoutRows } from './breakout-rows.ts'
import { breakoutsOf } from './breakouts.ts'
import { capsOf } from './caps.ts'
import { captureOf } from './capture.ts'
import { cellsOf, listsOf, mistakesOf, type ClosedTrade } from './cells.ts'
import { dailyOf } from './daily.ts'
import { afterPeakDays, dayReadings, equityPoints } from './equity.ts'
import { executionOf } from './execution.ts'
import { expectancyOf, winLossOf } from './expectancy.ts'
import { inCloseOrder, losingStreakOf, maxDrawdownOf, profitFactorOf, worstDayOf } from './figures.ts'
import { missedPlaysOf } from './missed-plays.ts'
import { outcomesOf, winRateOf } from './outcomes.ts'
import { playsOf } from './plays.ts'
import { mainTagsOf } from './main-tags.ts'
import { entryVerdictOf, processOf } from './process.ts'
import { rollingOf } from './rolling.ts'
import { dayRows, planRows, tradeRows, whoOf, type DayRow, type PlanRow, type Table, type TradeRow, type Who } from './rows.ts'
import { skillsOf, type SkillRules } from './skills.ts'
import { speedOf } from './speed.ts'
import { tradesTableOf } from './trades-table.ts'
import { versusOf, type Pair } from './versus.ts'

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

const closedOf = (trades: readonly TradeRow[]): ClosedTrade[] =>
  trades.flatMap((trade) => (trade.closed && trade.net_minor !== null ? [{ ...trade, figure: { net_minor: trade.net_minor, r_hundredths: trade.r_hundredths } }] : []))

/** Closed trades by the #plan they were recorded from. */
function byPlan(closed: readonly ClosedTrade[]): Map<string, ClosedTrade[]> {
  const groups = new Map<string, ClosedTrade[]>()
  for (const trade of closed) if (trade.plan_card_id !== null) groups.set(trade.plan_card_id, [...(groups.get(trade.plan_card_id) ?? []), trade])
  return groups
}

/** His rules as they stand — every day row holds the same (they are Settings at the read, D-895). */
const rulesOf = (days: readonly DayRow[]): SkillRules => {
  const last = days.at(-1)
  return { end_moods: last?.end_moods ?? [], reentry_gap_min: last?.reentry_gap_min ?? null }
}

/**
 * **The statistics page's report, from ANALYTICS-1's datasets alone** (STATS-1A, D-893 … D-897; STATS-1B, D-905 …
 * D-907) — the same tables the export writes, as header and cells, so a parse of the CSVs gives the same report.
 * `tables` reach back to the account's first day: a peak, a carried position, "the previous day" and a pyramid's leg 1
 * need what came before the range; every figure is then of the range's own trades, plans and days (by the journal day a
 * card is filed under, as the export's range). `pair`, for a SIM account beside the mechanical player, is read by
 * «مکانیکی در برابر من» alone; no other figure sees it.
 */
export function statsOf(tables: readonly Table[], scope: StatsScope, pair: Pair | null = null): StatsReport {
  const { from, to } = scope
  const who = whoOf(tables, scope.account)
  const inRange = (day: string): boolean => day >= from && day <= to
  const trades = tradeRows(tables)
  const days = dayRows(tables).sort((a, b) => (a.journal_day < b.journal_day ? -1 : 1))
  const rangeTrades = trades.filter((trade) => inRange(trade.journal_day))
  const closed = closedOf(rangeTrades)
  const ordered = inCloseOrder(closed)
  const rangeDays = days.filter((day) => inRange(day.journal_day))
  const rangePlans = planRows(tables).filter((plan) => inRange(plan.journal_day))
  const planIds = new Set(rangePlans.map((plan) => plan.card_id))
  const breakouts = breakoutRows(tables)
  const closedFromPlan = byPlan(closedOf(trades))
  const entryOf = entryVerdictOf(trades)
  const readings = dayReadings(days, trades, from, to)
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
      points: equityPoints(readings),
      profit_factor: profitFactorOf(closed),
      max_drawdown: maxDrawdownOf(ordered, rangeDays[0]?.balance_start_minor ?? null),
      losing_streak: losingStreakOf(ordered),
      worst_day: worstDayOf(rangeDays),
    },
    missed: missedOf(rangePlans),
    process: processOf(closed, entryOf),
    skills: skillsOf({ plans: rangePlans, breakouts: new Map(breakouts.map((row) => [row.card_id, row])), trades: rangeTrades, rules: rulesOf(days), entryOf }),
    breakouts: breakoutsOf(breakouts.filter((row) => planIds.has(row.card_id) && row.outcome !== null), closedFromPlan),
    capture: captureOf(closed),
    versus: pair === null ? null : versusOf(pair, from, to),
    speed: speedOf(rangePlans),
    // STATS-1C group A (D-986) — over the closed trades in close order, so the bootstrap reads them in one order.
    expectancy: expectancyOf(ordered.map((trade) => trade.figure)),
    win_loss: winLossOf(ordered.map((trade) => trade.figure)),
    rolling: { w20: rollingOf(ordered, ROLLING_WINDOWS.w20), w50: rollingOf(ordered, ROLLING_WINDOWS.w50) },
    plays: playsOf(ordered),
    main_tags: mainTagsOf(ordered),
    // PLAYS-1C (D-1003) — a risk typed afterwards, KEPT APART: the expectancy's own figure over the closed trades with no
    // recorded R and a typed one, alone — never added to the line above, nor to a play, a window or a day.
    typed_later: expectancyOf(ordered.flatMap((trade) => (trade.figure.r_hundredths === null && trade.typed_later_r_hundredths !== null ? [{ net_minor: trade.figure.net_minor, r_hundredths: trade.typed_later_r_hundredths }] : []))),
    // STATS-1C group B (D-987) — the caps from the curve's own readings, never a second balance read.
    win_rate: winRateOf(closed),
    caps: capsOf(readings, { daily_bp: days.at(-1)?.r30_bp ?? null, total_bp: days.at(-1)?.r31_bp ?? null, total_trailing: days.at(-1)?.r31_mode === 'trailing' }),
    daily: dailyOf(rangeDays),
    outcomes: outcomesOf(closed),
    trades: tradesTableOf(ordered),
    // PLAY-1A (D-994) — the missed plans per play: hypothetical, read from the plans alone, never beside a trade.
    missed_plays: missedPlaysOf(rangePlans),
  }
}
