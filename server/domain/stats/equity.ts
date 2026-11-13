import { riskBudgetMinor } from '../../../shared/risk.ts'
import type { EquityPoint } from '../../../shared/schemas/stats.ts'
import type { DayRow, TradeRow } from './rows.ts'

/**
 * **«منحنی اکوئیتی»'s points** (Toma, the brief's amendment B; D-897). Every figure is a column of `v_days` or
 * `v_trades_enriched`, or a sum of them; nothing is stored and nothing is guessed.
 *
 * - **Peak**: what he paid in, plus the highest his closed P/L has stood at a day's end — R8's own rule (`drawdownOf`)
 *   and the header's (D-558), so a deposit is never a new high. 0 P/L is the first peak.
 * - **R31's floor**: its base less `riskBudgetMinor` of it — the base the initial balance (static), as
 *   `prop-drawdown.ts` judges it. **Trailing has no floor here** (PLAY-1A item 00, D-990): MetaTrader trails the peak deal
 *   by deal and the journal keeps it by day, so a floor under the day-end peak could draw a breach that never happened (a
 *   dip, then a gain the same day) or more room than there was — the tile says "not measured", and so does the curve.
 *   **R30's floor**: the day's start basis less its limit — the start
 *   balance, by his choice or when nothing was open across the day's start; otherwise unknown, never the balance passed
 *   off as an equity (D-674).
 * - **The day's lowest equity** (the owner's ruling R1): with nothing open across its start or end, and an MAE reading
 *   for each of its positions, the least of its start and end balances and, for each position, the balance before it
 *   opened plus its worst move (`mae_money`). Positions that overlapped have their worst moves added — the worst case of
 *   the readings, not a moment seen, so the point is marked `bound`. MAE is the price's move alone: a position's own
 *   commission is not in it. Anything short of that is null.
 */
interface Peaked {
  readonly row: DayRow
  readonly peak_minor: number
  readonly new_peak: boolean
}

function peaked(days: readonly DayRow[]): Peaked[] {
  let pnl = 0
  let peak = 0
  return days.map((row) => {
    pnl += row.pnl_day_minor
    const new_peak = pnl > peak
    if (new_peak) peak = pnl
    return { row, peak_minor: row.balance_end_minor - pnl + peak, new_peak }
  })
}

/**
 * **«روز بعد از سقف جدید»** (G-RES, RES-1 item 3): the days whose previous day with a P/L closed at a new peak — the
 * pre-spend check. A day with no P/L (a note, a deposit) is not "the previous day".
 */
export function afterPeakDays(days: readonly DayRow[]): Set<string> {
  const after = new Set<string>()
  let previous: Peaked | null = null
  for (const day of peaked(days)) {
    if (previous?.new_peak === true) after.add(day.row.journal_day)
    if (day.row.pnl_day_minor !== 0) previous = day
  }
  return after
}

const instant = (iso: string): number => Date.parse(iso)

/** Whether nothing he journalled was open across the day's start: no earlier trade still open, or closed on or after it. */
function flatAtStart(day: string, trades: readonly TradeRow[]): boolean {
  return trades.every((trade) => trade.journal_day >= day || (trade.closed_day !== null && trade.closed_day < day))
}

function equityLow(row: DayRow, trades: readonly TradeRow[]): { low: number | null; bound: boolean } {
  const day = row.journal_day
  if (!flatAtStart(day, trades)) return { low: null, bound: false }
  const own = trades.filter((trade) => trade.journal_day === day)
  const read = own.flatMap((trade) =>
    trade.closed_day === day && trade.closed_at !== null && trade.net_minor !== null && trade.mae_minor !== null
      ? [{ fill: instant(trade.occurred_at), close: instant(trade.closed_at), net: trade.net_minor, worst: Math.min(0, trade.mae_minor), id: trade.card_id }]
      : [])
  if (read.length !== own.length) return { low: null, bound: false }
  // Every balance move of the day must be one of these positions (data-integrity-reviewer, M1): a deposit filed that
  // day, or a #result settling no #trade, moved it at a moment the row does not hold — the low would be a guess.
  const measured = read.reduce((total, position) => total + position.net, 0)
  if (row.balance_end_minor - row.balance_start_minor !== row.pnl_day_minor || measured !== row.pnl_day_minor) return { low: null, bound: false }
  let low = Math.min(row.balance_start_minor, row.balance_end_minor)
  let bound = false
  for (const position of read) {
    const others = read.filter((other) => other.id !== position.id)
    const realised = others.filter((other) => other.close <= position.fill).reduce((total, other) => total + other.net, 0)
    const overlapping = others.filter((other) => other.fill < position.close && other.close > position.fill)
    bound ||= overlapping.length > 0
    low = Math.min(low, row.balance_start_minor + realised + position.worst + overlapping.reduce((total, other) => total + other.worst, 0))
  }
  return { low, bound }
}

/**
 * The floor under a base: the base less its limit, as `prop-drawdown.ts` works the limit (`riskBudgetMinor`) — and none
 * on a base that is no positive amount, where R31 is `unavailable` there too (D-673's M1; data-integrity-reviewer, m1).
 */
const floorOf = (limitBp: number | null, baseMinor: number | null): number | null =>
  limitBp === null || baseMinor === null || baseMinor <= 0 ? null : baseMinor - riskBudgetMinor(limitBp, baseMinor)

/**
 * **A range day's readings — the curve's, and the only ones the caps read** (STATS-1C B1, D-987): its row, its peak,
 * its lowest equity (or null) and whether that is an overlap's worst case, and the bases R30 and R31 are judged from —
 * R30's the day's start balance when he judges by it or nothing was carried in, else null (D-674); R31's the initial
 * balance (static), and none when it trails (D-990: the journal keeps the peak by day, MetaTrader by deal — `caps.ts`).
 * One computation, so the chart's floors and the drawdown bars read the same numbers — trailing too: neither has one.
 */
export interface DayReading {
  readonly row: DayRow
  readonly peak_minor: number
  readonly low_minor: number | null
  readonly bound: boolean
  readonly r30_base_minor: number | null
  /** R31's base: the initial balance (static); null when R31 trails — not measured, so no floor is drawn (D-990). */
  readonly r31_base_minor: number | null
}

/** One reading per day of the range that has a row, in day order; `days` and `trades` reach back to the account's start. */
export function dayReadings(days: readonly DayRow[], trades: readonly TradeRow[], from: string, to: string): DayReading[] {
  return peaked(days).flatMap(({ row, peak_minor }) => {
    if (row.journal_day < from || row.journal_day > to) return []
    const { low, bound } = equityLow(row, trades)
    const r30_base_minor = row.r30_basis === 'balance_sod' || flatAtStart(row.journal_day, trades) ? row.balance_start_minor : null
    return [{ row, peak_minor, low_minor: low, bound, r30_base_minor, r31_base_minor: row.r31_mode === 'trailing' ? null : row.initial_minor }]
  })
}

/** One point per day of the range that has a row, in day order — the readings, as the chart draws them. */
export function equityPoints(readings: readonly DayReading[]): EquityPoint[] {
  return readings.map(({ row, peak_minor, low_minor, bound, r30_base_minor, r31_base_minor }) => ({
    day: row.journal_day,
    balance_minor: row.balance_end_minor,
    equity_low_minor: low_minor,
    bound,
    peak_minor,
    r31_floor_minor: floorOf(row.r31_bp, r31_base_minor),
    r30_floor_minor: floorOf(row.r30_bp, r30_base_minor),
  }))
}
