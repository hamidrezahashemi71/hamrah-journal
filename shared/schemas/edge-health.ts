import { z } from 'zod'

import { BrokerSymbolSchema } from './deal.ts'
import { PriceScaleSchema } from './instrument.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema, MinorAmountSchema, ScaledPriceSchema } from './primitives.ts'

/**
 * **SIG-C's two rows, as the code reads them** (migration 0056, D-886 … D-889) — the DDL holds the same rules by name; a
 * restore and the weekly pass both go through these. The by-hour sums are held here, where a CHECK cannot reach.
 *
 * - `edge_health`: one week's run of the declared candidate over the last 60 broker days.
 * - `signal_reconciliations`: one taken shadow signal — the backtest's walk beside his trade, and the gap.
 */

const Count = z.int().nonnegative()
const Whole = z.int()

export const EdgeHourSchema = z.strictObject({
  hour: z.int().min(0).max(23),
  trades: z.int().positive(),
  sum_r_hundredths: Whole,
  net_minor: MinorAmountSchema,
})
export type EdgeHour = z.infer<typeof EdgeHourSchema>

export const EdgeHealthSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  symbol: BrokerSymbolSchema,
  period_from: LocalDaySchema,
  period_to: LocalDaySchema,
  days: z.int().positive(),
  trend_days: Count,
  trades: Count,
  sum_r_hundredths: Whole,
  net_minor: MinorAmountSchema,
  start_balance_minor: z.int().positive(),
  max_dd_bp: z.int().min(0).max(10_000),
  max_dd_minor: Count,
  by_hour: z.array(EdgeHourSchema),
  price_scale: PriceScaleSchema,
  computed_at: IsoInstantSchema,
}).superRefine((row, context) => {
  const issue = (message: string): void => { context.addIssue({ code: 'custom', message }) }
  if (row.period_from > row.period_to) issue('the period runs forward')
  if (row.trend_days > row.days) issue('trend days are days of the window')
  if (row.trades === 0 && (row.sum_r_hundredths !== 0 || row.net_minor !== 0 || row.max_dd_bp !== 0 || row.max_dd_minor !== 0 || row.by_hour.length > 0)) {
    issue('a run that took nothing has nothing to sum, and no drawdown')
  }
  const hours = row.by_hour.map((hour) => hour.hour)
  if (hours.some((hour, index) => index > 0 && hour <= (hours[index - 1] as number))) issue('the hours ascend, each once')
  const sum = (pick: (hour: EdgeHour) => number): number => row.by_hour.reduce((total, hour) => total + pick(hour), 0)
  if (sum((hour) => hour.trades) !== row.trades || sum((hour) => hour.sum_r_hundredths) !== row.sum_r_hundredths || sum((hour) => hour.net_minor) !== row.net_minor) {
    issue('the hours add up to the run')
  }
})
export type EdgeHealth = z.infer<typeof EdgeHealthSchema>

export const BacktestOutcomeSchema = z.enum(['TARGET', 'STOP', 'BE', 'TIME', 'UNFILLED'])

const Minute = z.int().positive().refine((seconds) => seconds % 60 === 0, 'a whole minute')

export const SignalReconciliationSchema = z.strictObject({
  signal_id: IdSchema,
  account_id: IdSchema,
  trade_card_id: IdSchema,
  price_scale: PriceScaleSchema,
  bt_outcome: BacktestOutcomeSchema,
  bt_fill_time: Minute.nullable(),
  bt_fill_scaled: ScaledPriceSchema.nullable(),
  bt_exit_time: Minute.nullable(),
  bt_exit_scaled: ScaledPriceSchema.nullable(),
  real_fill_time: z.int().positive(),
  real_fill_scaled: ScaledPriceSchema,
  real_exit_time: z.int().positive(),
  real_exit_scaled: ScaledPriceSchema,
  volume_lots_hundredths: z.int().positive(),
  real_r_hundredths: Whole,
  bt_r_hundredths: Whole,
  gap_r_hundredths: Whole,
  real_net_minor: MinorAmountSchema,
  bt_net_minor: MinorAmountSchema,
  gap_minor: MinorAmountSchema,
  reconciled_at: IsoInstantSchema,
}).superRefine((row, context) => {
  const issue = (message: string): void => { context.addIssue({ code: 'custom', message }) }
  if (row.gap_r_hundredths !== row.real_r_hundredths - row.bt_r_hundredths || row.gap_minor !== row.real_net_minor - row.bt_net_minor) {
    issue('the gap is his figure less the backtest\'s')
  }
  const unfilled = row.bt_outcome === 'UNFILLED'
  if ([row.bt_fill_time, row.bt_fill_scaled, row.bt_exit_time, row.bt_exit_scaled].some((value) => (value === null) !== unfilled)) {
    issue('a filled backtest has its fill and exit; an unfilled one has neither')
  }
  if (unfilled && (row.bt_r_hundredths !== 0 || row.bt_net_minor !== 0)) issue('an unfilled backtest has no figures')
  if (row.bt_fill_time !== null && row.bt_exit_time !== null && row.bt_exit_time < row.bt_fill_time) issue('the backtest exits after it fills')
  if (row.real_exit_time < row.real_fill_time) issue('his exit follows his fill')
})
export type SignalReconciliation = z.infer<typeof SignalReconciliationSchema>
