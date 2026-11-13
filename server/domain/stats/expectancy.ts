import type { Expectancy, WinLoss } from '../../../shared/schemas/stats-expectancy.ts'
import { amountOf, scaledRatio, sumOf, type Figure } from './arithmetic.ts'
import { meanInterval } from './bootstrap.ts'

const HUNDREDTHS = 100

/**
 * **Expectancy — the mean per trade, never bare** (STATS-1C A1, D-986): money over the n trades, R over the r_n of
 * them that have one (`amountOf`'s mean), the rest counted as `r_unknown_n` — never 0, never dropped — and the 95 %
 * bootstrap interval of the R mean over the known R's, in the order given (close order: the same journal, the same
 * interval). Null with no trade.
 */
export function expectancyOf(figures: readonly Figure[]): Expectancy | null {
  const { n, per_trade: mean } = amountOf(figures)
  if (mean === null) return null
  const known = figures.flatMap((figure) => (figure.r_hundredths === null ? [] : [figure.r_hundredths]))
  const interval = meanInterval(known)
  return { ...mean, n, r_unknown_n: n - known.length, r_low_hundredths: interval?.low ?? null, r_high_hundredths: interval?.high ?? null }
}

/**
 * `avg win ÷ |avg loss|` in hundredths, from the sums so nothing is rounded twice: Σwin × n_loss ÷ (|Σloss| × n_win).
 * Null when either side has nothing to divide by — or a side's sum has the wrong sign (an R that disagrees with its net
 * is never hidden behind an absolute value; data-integrity-reviewer m5).
 */
function ratioOf(win: number | null, winN: number, loss: number | null, lossN: number): number | null {
  if (win === null || loss === null || winN === 0 || lossN === 0 || win < 0 || loss >= 0) return null
  return scaledRatio(win * lossN, HUNDREDTHS, -loss * winN)
}

/**
 * **Average win, average loss, and their ratio** (STATS-1C A2): a win is net > 0, a loss net < 0 — a net of exactly 0
 * is in neither and counted (`flat_n`). Every trade keeps its own R: a «سر به سر» close with a small loss is a loss here
 * at its real R (the owner's Q4). The ratio's R is over the trades of each side that have one.
 */
export function winLossOf(figures: readonly Figure[]): WinLoss {
  const wins = figures.filter((figure) => figure.net_minor > 0)
  const losses = figures.filter((figure) => figure.net_minor < 0)
  const win = sumOf(wins)
  const loss = sumOf(losses)
  const net = ratioOf(win.net_minor, wins.length, loss.net_minor, losses.length)
  return {
    wins: amountOf(wins),
    losses: amountOf(losses),
    flat_n: figures.length - wins.length - losses.length,
    payoff: net === null ? null : { net_hundredths: net, r_hundredths: ratioOf(win.r_hundredths, win.r_n, loss.r_hundredths, loss.r_n) },
  }
}
