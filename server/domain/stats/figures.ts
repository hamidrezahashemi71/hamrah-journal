import type { Equity } from '../../../shared/schemas/stats.ts'
import { scaledRatio, sumOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'
import type { DayRow } from './rows.ts'

const HUNDREDTHS = 100
const BASIS_POINTS = 10_000

/** Closed trades in the order they closed — the order a balance fell and rose in; ties by id, so the order is one. */
export function inCloseOrder(trades: readonly ClosedTrade[]): ClosedTrade[] {
  const at = (trade: ClosedTrade): number => Date.parse(trade.closed_at ?? trade.occurred_at)
  return [...trades].sort((a, b) => at(a) - at(b) || (a.card_id < b.card_id ? -1 : 1))
}

/** **Profit factor** — gross win over gross loss in money, hundredths; null with no loss to divide by (no ∞, no NaN). */
export function profitFactorOf(trades: readonly ClosedTrade[]): Equity['profit_factor'] {
  const win = trades.reduce((total, trade) => total + Math.max(0, trade.figure.net_minor), 0)
  const loss = trades.reduce((total, trade) => total + Math.max(0, -trade.figure.net_minor), 0)
  return { hundredths: loss === 0 ? null : scaledRatio(win, HUNDREDTHS, loss), n: trades.length, gross_win_minor: win, gross_loss_minor: loss }
}

/**
 * **The largest fall of closed P/L from its peak**, trade by trade in close order over the range: its money and the
 * R of the same trades (R5 — never the R alone), how many trades it took, and its share of the balance at that peak
 * (the balance the range's first day started from, plus the peak). Null when it never fell.
 */
export function maxDrawdownOf(ordered: readonly ClosedTrade[], startBalanceMinor: number | null): Equity['max_drawdown'] {
  let pnl = 0
  let peak = 0
  let peakAt = -1
  let worst: { fall: number; first: number; last: number; peak: number } | null = null
  for (const [index, trade] of ordered.entries()) {
    pnl += trade.figure.net_minor
    if (pnl > peak) {
      peak = pnl
      peakAt = index
    }
    if (peak - pnl > (worst === null ? 0 : worst.fall)) worst = { fall: peak - pnl, first: peakAt + 1, last: index, peak }
  }
  if (worst === null) return null
  const { first, last, fall } = worst
  const stretch = ordered.slice(first, last + 1)
  const atPeak = startBalanceMinor === null ? null : startBalanceMinor + worst.peak
  return {
    fall: sumOf(stretch.map((trade) => trade.figure)),
    n: stretch.length,
    bp: atPeak === null || atPeak <= 0 ? null : scaledRatio(fall, BASIS_POINTS, atPeak),
    from_day: stretch[0]?.closed_day ?? '',
    to_day: stretch.at(-1)?.closed_day ?? '',
  }
}

/** **The longest run of losing trades** in close order — the earliest of equal runs — with its money and R. */
export function losingStreakOf(ordered: readonly ClosedTrade[]): Equity['losing_streak'] {
  let best: ClosedTrade[] = []
  let run: ClosedTrade[] = []
  for (const trade of ordered) {
    run = trade.figure.net_minor < 0 ? [...run, trade] : []
    if (run.length > best.length) best = run
  }
  return best.length === 0 ? null : { n: best.length, total: sumOf(best.map((trade) => trade.figure)) }
}

/** **The worst day** — the least net of a day's own trades (`v_days`), the earliest of equals, with its R. */
export function worstDayOf(days: readonly DayRow[]): Equity['worst_day'] {
  const closed = days.flatMap((day) => (day.net_minor === null ? [] : [{ day, net: day.net_minor }]))
  const worst = closed.reduce<(typeof closed)[number] | null>((least, one) => (least === null || one.net < least.net ? one : least), null)
  return worst === null ? null : { day: worst.day.journal_day, total: { net_minor: worst.net, r_hundredths: worst.day.r_sum_hundredths, r_n: worst.day.r_n } }
}
