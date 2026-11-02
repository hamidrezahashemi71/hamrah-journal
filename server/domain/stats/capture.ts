import type { MoneyR } from '../../../shared/schemas/stats-figures.ts'
import type { Capture } from '../../../shared/schemas/stats-blocks.ts'
import { medianOf } from './arithmetic.ts'
import type { ClosedTrade } from './cells.ts'

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0)

/**
 * **BRK-3 B, «ضبط حرکت» — how much of the move was kept** (the owner's BRK-3 brief; D-907). Over the range's closed trades
 * that have an excursion reading (EXIT-PRICE part 2), taken trades only:
 *
 * - the median of each trade's `capture_pct` (realised R ÷ max-favourable R, ANALYTICS-1's column) — a trade whose best
 *   move was not in his favour has none (nothing to keep a share of, never a division by zero), so it is left out;
 * - what the best moves offered (Σ `mfe_money` · Σ `mfe_r`), what was realised (Σ net · Σ r), and the difference — the
 *   R given back — each money first, its R beside it (R5). The given-back R is over the trades that have both Rs.
 */
export function captureOf(closed: readonly ClosedTrade[]): Capture {
  const read = closed.flatMap((trade) => (trade.mfe_minor === null ? [] : [{ trade, mfe: trade.mfe_minor }]))
  const captures = read.flatMap(({ trade }) => (trade.capture_hundredths === null ? [] : [trade.capture_hundredths]))
  const withR = <T>(values: readonly (T | null)[]): T[] => values.filter((value): value is T => value !== null)
  const pair = (net: number, rs: readonly number[]): MoneyR => ({ net_minor: net, r_hundredths: rs.length === 0 ? null : sum(rs), r_n: rs.length })
  const both = read.flatMap(({ trade }) => (trade.mfe_r_hundredths === null || trade.figure.r_hundredths === null ? [] : [trade.mfe_r_hundredths - trade.figure.r_hundredths]))
  const available = sum(read.map(({ mfe }) => mfe))
  const realised = sum(read.map(({ trade }) => trade.figure.net_minor))
  return {
    n: read.length,
    median_capture_hundredths: medianOf(captures),
    capture_n: captures.length,
    available: pair(available, withR(read.map(({ trade }) => trade.mfe_r_hundredths))),
    realised: pair(realised, withR(read.map(({ trade }) => trade.figure.r_hundredths))),
    given_back: pair(available - realised, both),
  }
}
