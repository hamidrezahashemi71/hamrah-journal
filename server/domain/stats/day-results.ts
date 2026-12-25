import type { DayResults } from '../../../shared/schemas/day-results.ts'
import type { MoneyR } from '../../../shared/schemas/stats.ts'
import type { TradeLine } from '../../../shared/schemas/stats-layout.ts'
import { scaledRatio } from './arithmetic.ts'
import { closedOf } from './cells.ts'
import { dailyOf } from './daily.ts'
import { winLossOf } from './expectancy.ts'
import { inCloseOrder } from './figures.ts'
import { dayRows, tradeRows, whoOf, type DayRow, type Table, type TradeRow, type Who } from './rows.ts'
import { tradesTableOf } from './trades-table.ts'

export interface DayResultsScope {
  readonly account: Omit<Who, 'actor'>
  readonly day: string
}

const BASIS_POINTS = 10_000

/**
 * **«کارنامهٔ روز» — one journal day's own results, counted by «آمار»'s own functions** (DAY-STATS-1 C1, D-1155). Never a
 * second way of counting: the closed trades are `closedOf`'s, wins · losses · flat `winLossOf`'s (a net of exactly 0 is
 * flat — his «سربه‌سر», decided A), the net and its R the daily chart's own pair (`dailyOf`, `v_days.net`), the «طبق پلن»
 * answers and the best trade read off the trade table's own lines (`tradesTableOf`) — so for every day this answer IS what
 * «آمار» says of the range `day`…`day` (`day-results.integration.test.ts` pins it figure for figure).
 *
 * - **Trades** are the day's #trade cards, open or closed (`open_n` = those not closed — «آمار»'s `open_n`); **ideas** are
 *   its pyramids — the legs of one pyramid are one idea, whatever plan each came from; a trade of no known pyramid is its
 *   own idea, so the count is an upper bound there, never too few.
 * - **The balance** is the journal's own, derived (CLAUDE.md rule 2): the day's start, its end, and its P/L by the cards
 *   filed under it (D-205; a deposit is never P/L, D-340). Its percent of the start is null for a start that is no
 *   positive amount (D-102) — checked BEFORE `scaledRatio`, which refuses a divisor ≤ 0. `moved_otherwise`: the balance's
 *   change differs from the day's closed trades' net, either way — a trade of the day closed by a card filed on another
 *   day, a close of another day's trade, a #result settling no #trade, a #result whose trade is in the bin, an open
 *   trade's own commission or swap (D-312), a deposit — so the box can say the two disagree (data-integrity-reviewer,
 *   MINOR 1 and NOTE 2). A sum against a sum: two causes that cancel exactly are not seen (NOTE 3).
 * - **No day row** (no live card filed that day): zeros, and no balance.
 *
 * `tables` need hold only the day: every derived cell is read from the day's own input and the account-wide reads, and
 * a settling card filed on a later day is read across days (data-integrity-reviewer, the plan's §12). The veil is the
 * page's (as D-1018's table): the answer carries the money, a hidden form draws none of it.
 */
export function dayResultsOf(tables: readonly Table[], scope: DayResultsScope): DayResults {
  const { day } = scope
  const who = whoOf(tables, scope.account)
  const row = dayRows(tables).find((one) => one.journal_day === day) ?? null
  return resultsOfDay({ day, currency: who.currency, trades: tradeRows(tables).filter((trade) => trade.journal_day === day), row })
}

/** One day as its rows: its own trades, and its `v_days` row — null when no card is filed on it. */
export interface DayInput {
  readonly day: string
  readonly currency: string
  readonly trades: readonly TradeRow[]
  readonly row: DayRow | null
}

/** **The one count of a day**, from its parsed rows — «کارنامهٔ روز»'s, and every cell of «نقشهٔ عملکرد»'s (HEATMAP-1, `day-heat.ts`). */
export function resultsOfDay({ day, currency, trades, row }: DayInput): DayResults {
  const ordered = inCloseOrder(closedOf(trades))
  const lines = tradesTableOf(ordered)
  const net = row === null ? null : (dailyOf([row])[0]?.total ?? null)
  const { wins, losses, flat_n } = winLossOf(ordered.map((trade) => trade.figure))
  return {
    day,
    currency,
    trades: { n: trades.length, open_n: trades.length - ordered.length, ideas_n: ideasOf(trades) },
    closed: { n: ordered.length, wins, losses, flat_n, net },
    adherence: {
      yes: lines.filter((line) => line.plan_adherence === 'YES').length,
      partly: lines.filter((line) => line.plan_adherence === 'PARTLY').length,
      no: lines.filter((line) => line.plan_adherence === 'NO').length,
      unanswered: lines.filter((line) => line.plan_adherence === null).length,
    },
    best: bestOf(lines),
    balance: row === null ? null : balanceOf(row, net),
  }
}

/** One idea per pyramid; a trade whose pyramid is not known is its own (never merged by a guess). */
const ideasOf = (trades: readonly TradeRow[]): number =>
  new Set(trades.map((trade) => (trade.pyramid_id === null ? `card ${trade.card_id}` : `pyramid ${trade.pyramid_id}`))).size

/**
 * The closed trade with the highest R — ties to the earliest fill by instant (`Date.parse`: instants carry different
 * offsets, so never string order), then the card id. None when no closed trade has an R. Its whole line's figure, so its
 * R stands beside its money (R5).
 */
function bestOf(lines: readonly TradeLine[]): DayResults['best'] {
  let best: (TradeLine & { readonly r: number }) | null = null
  for (const line of lines) {
    const r = line.figure.r_hundredths
    if (r === null) continue
    if (best === null || r > best.r || (r === best.r && earlier(line, best))) best = { ...line, r }
  }
  return best === null ? null : { card_id: best.card_id, occurred_at: best.occurred_at, figure: best.figure, direction: best.direction, symbol: best.symbol }
}

const earlier = (a: TradeLine, b: TradeLine): boolean => {
  const at = Date.parse(a.occurred_at) - Date.parse(b.occurred_at)
  return at < 0 || (at === 0 && a.card_id < b.card_id)
}

function balanceOf(row: DayRow, net: MoneyR | null): NonNullable<DayResults['balance']> {
  const { balance_start_minor: start, balance_end_minor: end, pnl_day_minor: pnl } = row
  return {
    start_minor: start,
    end_minor: end,
    pnl_minor: pnl,
    pnl_bp: start <= 0 ? null : scaledRatio(pnl, BASIS_POINTS, start),
    // No trade of the day closed: any P/L at all came from elsewhere. A deposit moves the end without any P/L (D-340).
    moved_otherwise: end - start !== pnl || (net === null ? pnl !== 0 : net.net_minor !== pnl),
  }
}
