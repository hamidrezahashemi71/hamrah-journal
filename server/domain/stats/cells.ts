import { MISTAKE_IDS } from '../../../shared/mistakes/index.ts'
import { AFTER_CLOSE, DIMENSIONS, STATS_MIN_N, type Cell, type Dimension, type StatsReport } from '../../../shared/schemas/stats.ts'
import { amountOf, type Figure } from './arithmetic.ts'
import { closeReasons } from './execution.ts'
import type { TradeRow } from './rows.ts'

/** A closed trade, with the figure it adds to every cell it is in. */
export type ClosedTrade = TradeRow & { readonly figure: Figure }

/**
 * **The closed trades, as «آمار» reads them** — a trade counts once it is closed with its net known (any settling card
 * closes one in the datasets' reading), its figure the net and the R of `v_trades_enriched`. Shared by the report and the
 * day's results (DAY-STATS-1 C1, D-1155), so the two never count a different set.
 */
export const closedOf = (trades: readonly TradeRow[]): ClosedTrade[] =>
  trades.flatMap((trade) => (trade.closed && trade.net_minor !== null ? [{ ...trade, figure: { net_minor: trade.net_minor, r_hundredths: trade.r_hundredths } }] : []))

const PLAN_AGE_SHORT_MIN = 10
const PLAN_AGE_LONG_MIN = 60
const LOSS_GAP_MIN = 15

/**
 * **Which cell of each dimension a trade is in** (the brief; D-896) — a value as the dataset spells it, or the brief's
 * bucket. Null is "not said" (no setup named, no mood set, a trade not stamped): a cell of its own, never folded into
 * another. The buckets: plan age < 10 / 10–60 / > 60 min / no plan; since the last loss < 15 / ≥ 15 / none; trade
 * 1 / 2 / 3+; the exit's one reason (`closeReasons`), MIXED when its closes differ; the day after a new peak, or not. A
 * trade whose play was named after its close is in ONE cell of the play's dimension, `AFTER_CLOSE`, never in that play's
 * (D-1188) — a key no play's title can be: a title is «Main» or ends in its version.
 */
export function keyOf(dimension: Dimension, trade: TradeRow, afterPeak: ReadonlySet<string>): string | null {
  const keys: Record<Dimension, () => string | null> = {
    setup: () => (trade.setup_named_after_close === true ? AFTER_CLOSE : trade.setup),
    entry_type: () => trade.entry_type,
    entry_mood: () => trade.entry_mood,
    session: () => trade.session,
    plan_age: () => {
      if (!trade.from_plan) return 'NO_PLAN'
      if (trade.plan_age_min === null) return null
      if (trade.plan_age_min < PLAN_AGE_SHORT_MIN) return 'LT10'
      return trade.plan_age_min <= PLAN_AGE_LONG_MIN ? '10_60' : 'GT60'
    },
    since_loss: () => {
      if (trade.since_last_loss_min === null) return 'NONE'
      return trade.since_last_loss_min < LOSS_GAP_MIN ? 'LT15' : 'GE15'
    },
    trade_no: () => (trade.trade_no === null ? null : trade.trade_no >= 3 ? '3+' : String(trade.trade_no)),
    exit_reason: () => {
      const reasons = [...new Set(closeReasons(trade).filter((reason) => reason !== null))]
      return reasons.length === 0 ? null : reasons.length === 1 ? (reasons[0] ?? null) : 'MIXED'
    },
    after_peak: () => (afterPeak.has(trade.journal_day) ? 'YES' : 'NO'),
    order_type: () => trade.order_type, // GREEN-4 (D-983): MARKET, STOP or LIMIT — null, «ثبت نشده», when it was not read
  }
  return keys[dimension]()
}

/** Every cell of every dimension that holds a trade, in the dimensions' order and each dimension's keys sorted. */
export function cellsOf(trades: readonly ClosedTrade[], afterPeak: ReadonlySet<string>): Cell[] {
  return DIMENSIONS.flatMap((dimension) => {
    const groups = new Map<string | null, Figure[]>()
    for (const trade of trades) {
      const key = keyOf(dimension, trade, afterPeak)
      groups.set(key, [...(groups.get(key) ?? []), trade.figure])
    }
    return [...groups.entries()].sort(([a], [b]) => byKey(a, b)).map(([key, figures]) => ({ dimension, key, amount: amountOf(figures) }))
  })
}

const byKey = (a: string | null, b: string | null): number => (a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1)

/**
 * **The page's three lists — ordering only, no word of advice** (G-RES; D-896). «چه چیزی کار می‌کند»: the cells of at
 * least `STATS_MIN_N` trades that made money, the most first; «چه چیزی هزینه داشت»: those that made none or lost,
 * the most lost first; and every smaller cell apart, its n alone drawn (the owner's ruling R2). Dollars order them (R5).
 */
export function listsOf(cells: readonly Cell[]): Pick<StatsReport, 'works' | 'costs' | 'small'> {
  const sized = cells.filter((cell) => cell.amount.n >= STATS_MIN_N)
  const net = (cell: Cell): number => cell.amount.sum.net_minor
  return {
    works: sized.filter((cell) => net(cell) > 0).sort((a, b) => net(b) - net(a)),
    costs: sized.filter((cell) => net(cell) <= 0).sort((a, b) => net(a) - net(b)),
    small: cells.filter((cell) => cell.amount.n < STATS_MIN_N),
  }
}

/** **The mistake table** — every tag of the registry, PRE_SPEND among them, a trade counted in each of its tags' rows. */
export function mistakesOf(trades: readonly ClosedTrade[]): StatsReport['mistakes'] {
  return MISTAKE_IDS.map((tag) => ({ tag, amount: amountOf(trades.filter((trade) => trade.mistake_tags.includes(tag)).map((trade) => trade.figure)) }))
}
