import type { MoneyR } from '../../../shared/schemas/stats-figures.ts'
import type { DailyPoint } from '../../../shared/schemas/stats-layout.ts'
import type { DayRow } from './rows.ts'

/**
 * **Daily P&L and its running sum** (STATS-1C B2, D-987): per range day, `v_days.net` — the day's own closed trades,
 * the measure of record — with `r_sum`/`r_n` beside it (the pair the dictionary names, R5); null on a day none closed.
 * The running Σ from the range's start: money over every day, R over the days with one (null until one has). It is the
 * trades' P&L, so it can differ from the curve's balance on a day with an adjustment or a #result settling no #trade.
 */
export function dailyOf(rangeDays: readonly DayRow[]): DailyPoint[] {
  let cumulative: MoneyR = { net_minor: 0, r_hundredths: null, r_n: 0 }
  return rangeDays.map((row) => {
    const total: MoneyR | null = row.net_minor === null ? null : { net_minor: row.net_minor, r_hundredths: row.r_sum_hundredths, r_n: row.r_n }
    if (total !== null) {
      const before = cumulative.r_hundredths
      const added = total.r_hundredths
      cumulative = {
        net_minor: cumulative.net_minor + total.net_minor,
        r_hundredths: added === null ? before : before === null ? added : before + added,
        r_n: cumulative.r_n + total.r_n,
      }
    }
    return { day: row.journal_day, total, cumulative }
  })
}
