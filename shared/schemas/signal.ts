import { z } from 'zod'

import { brokerDayOfUnix } from '../broker-day.ts'
import { BrokerSymbolSchema } from './deal.ts'
import { PriceScaleSchema } from './instrument.ts'
import { CurrencySchema, DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, ScaledPriceSchema } from './primitives.ts'
import { SignalHistoryRowSchema } from './signal-history.ts'
import { SignalPlanLinkSchema } from './signal-plan.ts'

/**
 * **SIG-A's two rows, as the code reads them** (migration 0052, D-856) — the DDL holds the same rules by name; a restore
 * and the pass both go through these.
 *
 * - `signals`: every SP2L hit the journal found on MetaTrader's closed M1 bars — SHADOW, written and never alerted.
 * - `context_proposals`: the 09:30 proposal of the day's context — never the context in force; his CTX-1 call is.
 */

/** The CTX-1 call in force when a signal completed; NONE when he had made none that day. */
export const SignalContextSchema = z.enum(['UP', 'DOWN', 'RANGE', 'NONE'])
export type SignalContext = z.infer<typeof SignalContextSchema>

/** SIG-A writes SHADOW only; the other three are SIG-B's. */
export const SignalStatusSchema = z.enum(['SHADOW', 'ALERTED', 'MISSED', 'TAKEN'])

export const SignalSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  symbol: BrokerSymbolSchema,
  /** The signal bar's opening minute, broker clock — the reference's `signal_t`. */
  signal_time: z.int().positive().refine((seconds) => seconds % 60 === 0, 'a whole minute'),
  broker_day: LocalDaySchema,
  side: DirectionSchema,
  e1_scaled: ScaledPriceSchema,
  sl_scaled: ScaledPriceSchema,
  tp_scaled: ScaledPriceSchema,
  atr_scaled: z.int().nonnegative(),
  price_scale: PriceScaleSchema,
  broker_offset_minutes: z.int().min(-840).max(840).refine((minutes) => minutes % 15 === 0, 'a whole quarter of an hour'),
  context_in_force: SignalContextSchema,
  /** 1 a high-impact release within ±15 min, 0 none, null the calendar could not be read — never "no news". */
  news_blocked: z.union([z.literal(0), z.literal(1)]).nullable(),
  status: SignalStatusSchema,
  detected_at: IsoInstantSchema,
}).superRefine((row, context) => {
  const [low, high] = row.side === 'LONG' ? [row.sl_scaled, row.tp_scaled] : [row.tp_scaled, row.sl_scaled]
  if (!(low < row.e1_scaled && row.e1_scaled < high)) context.addIssue({ code: 'custom', message: 'the stop and target lie on their sides of E1' })
  if ((row.context_in_force === 'UP' && row.side === 'SHORT') || (row.context_in_force === 'DOWN' && row.side === 'LONG')) {
    context.addIssue({ code: 'custom', message: 'on a trend day only a with-direction signal is kept' })
  }
  if (brokerDayOfUnix(row.signal_time) !== row.broker_day) {
    context.addIssue({ code: 'custom', message: 'broker_day is the calendar day of signal_time' })
  }
})
export type Signal = z.infer<typeof SignalSchema>

export const ProposalLabelSchema = z.enum(['UP', 'DOWN', 'RANGE', 'UNKNOWN'])
export type ProposalLabel = z.infer<typeof ProposalLabelSchema>

export const ContextProposalRowSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  symbol: BrokerSymbolSchema,
  label: ProposalLabelSchema,
  /** (close − open) / (high − low), ten-thousandths, truncated toward zero. */
  ratio_bp: z.int().min(-10_000).max(10_000).nullable(),
  /** |close − open| / ATR(14, M5), hundredths, truncated. */
  move_atr_hundredths: z.int().nonnegative().nullable(),
  m5_bars: z.int().nonnegative(),
  computed_at: IsoInstantSchema,
}).refine(
  (row) => (row.label === 'UNKNOWN') === (row.ratio_bp === null) && (row.ratio_bp === null) === (row.move_atr_hundredths === null),
  'the figures go with a label, and neither with UNKNOWN',
)
export type ContextProposalRow = z.infer<typeof ContextProposalRowSchema>

/**
 * What the pass last met reading the bars, for the day view's line (SIG-A §4): read; a connector from before `ohlc=1`
 * (restart it once); no bars at all (no terminal, no connector, an answer it could not read); nothing to read yet.
 */
export const SignalReadingSchema = z.enum(['OK', 'OLD_CONNECTOR', 'UNAVAILABLE', 'IDLE'])
export type SignalReading = z.infer<typeof SignalReadingSchema>

/** `GET /api/signals/accounts/:id/days/:day`. */
export const SignalsDayViewSchema = z.strictObject({
  day: LocalDaySchema,
  signals: z.array(SignalSchema),
  reading: SignalReadingSchema,
  /** The #plans made from these signals (UX-11 item 29, 0080, D-1052): a row so linked offers no second. */
  plans: z.array(SignalPlanLinkSchema),
  /** Each signal's outcome, what he did, and his trade's own figures — in the signals' order (SIG-HIST-1, D-1074). */
  history: z.array(SignalHistoryRowSchema),
  /** The account's currency, for the figures' money. */
  currency: CurrencySchema,
  /** His `signal_notice` (0084): each new signal of today raises the desktop window — the box's speaker (DESK-NOTIFY-1, D-1136). */
  notice: z.boolean(),
})
export type SignalsDayView = z.infer<typeof SignalsDayViewSchema>

/** `GET /api/signals/accounts/:id/history`: an account's signals of broker days `[from, to]` with their lines (SIG-HIST-1, D-1076). */
export const SignalsRangeViewSchema = z.strictObject({
  from: LocalDaySchema,
  to: LocalDaySchema,
  signals: z.array(SignalSchema),
  history: z.array(SignalHistoryRowSchema),
  currency: CurrencySchema,
})
export type SignalsRangeView = z.infer<typeof SignalsRangeViewSchema>
