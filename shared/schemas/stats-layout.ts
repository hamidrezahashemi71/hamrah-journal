import { z } from 'zod'

import { LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { CountSchema, MoneyRSchema } from './stats-figures.ts'

/**
 * **STATS-1C group B — the page's layout** (the owner's brief B1–B4 and plan-mode rulings of 2026-11-13; D-987): the KPI
 * row's win rate and drawdown bars, the daily P&L, the outcome split and the trade table. Computed on every read from
 * `v_trades_enriched` and `v_days`, stored nowhere; R only beside its money (R5); absence null, never 0.
 */
const Bp = z.int().min(0).max(10_000)

/** **The win rate** (his Q4): net > 0 over every closed trade of the range — the KPI row's, and the one beside the split. */
export const WinRateSchema = z.strictObject({ n: CountSchema, wins_n: CountSchema, bp: Bp.nullable() })

/**
 * **A drawdown against the account's own cap** (B1): R30's (daily) or R31's (total), over the range's days. `off` when
 * the rule is off; `trailing` for R31 trailing, which the journal cannot measure (MetaTrader trails every deal, the
 * datasets keep the peak by day — data-integrity-reviewer S1); `unmeasured` when no day had both a base and a
 * lowest-equity reading; else the worst measured day — what it used (base − its lowest equity) of the cap
 * (`riskBudgetMinor` of the base), in money and in basis points floored (10 000 is the cap reached; past it a breach),
 * `bound` when that low is an overlap's worst case (so the drawdown is at most this), and how many days were measured
 * and how many were not.
 */
export const CapUseSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('off') }),
  z.strictObject({ state: z.literal('trailing'), limit_bp: z.int().positive() }),
  z.strictObject({ state: z.literal('unmeasured'), limit_bp: z.int().positive(), unmeasured_n: CountSchema }),
  z.strictObject({
    state: z.literal('measured'),
    limit_bp: z.int().positive(),
    day: LocalDaySchema,
    used_minor: MinorAmountSchema,
    cap_minor: MinorAmountSchema,
    used_bp: z.int().nonnegative(),
    bound: z.boolean(),
    measured_n: z.int().positive(),
    unmeasured_n: CountSchema,
  }),
])
export type CapUse = z.infer<typeof CapUseSchema>

/** **One day's P&L** (B2): `v_days`' net of the day's own closed trades with its R (null: none closed), and the Σ so far. */
export const DailyPointSchema = z.strictObject({ day: LocalDaySchema, total: MoneyRSchema.nullable(), cumulative: MoneyRSchema })
export type DailyPoint = z.infer<typeof DailyPointSchema>

/** **The outcome split** (B3), in the bar's fixed order; every closed trade in exactly one part. */
export const OUTCOME_PARTS = ['win', 'loss', 'breakeven', 'early_exit', 'outside_plan'] as const
export type OutcomePart = (typeof OUTCOME_PARTS)[number]
export const OutcomesSchema = z.strictObject({
  n: CountSchema,
  parts: z.array(z.strictObject({ part: z.enum(OUTCOME_PARTS), n: CountSchema, share_bp: Bp.nullable() })),
})
export type Outcomes = z.infer<typeof OutcomesSchema>

/** **A row of the trade table** (B4): which, when, its own money and R, his «طبق پلن», and the R:R its prices planned. */
export const TradeLineSchema = z.strictObject({
  card_id: z.string().min(1),
  journal_day: LocalDaySchema,
  occurred_at: z.string(),
  setup: z.string().nullable(),
  figure: MoneyRSchema,
  plan_adherence: z.enum(['YES', 'PARTLY', 'NO']).nullable(),
  /** |target − entry| ÷ |entry − stop| in hundredths (`plannedRrHundredths`) — a planned ratio, not a result in R. */
  rr_hundredths: z.int().nonnegative().nullable(),
  // UX-10B item 7 (D-1018): the table on both pages. Prices are the dataset's own decimal strings, shown and never parsed.
  symbol: z.string().nullable(),
  direction: z.enum(['LONG', 'SHORT']).nullable(),
  entry: z.string().nullable(),
  stop: z.string().nullable(),
  target: z.string().nullable(),
  /** The trade's own and its live closes', as far as recorded (`recordedCosts`) — parts of the net; null: none recorded. */
  swap_minor: z.int().nullable(),
  commission_minor: z.int().nullable(),
  /** The day its last close is filed under: its money is veiled by the later of this and `journal_day`. */
  closed_day: LocalDaySchema.nullable(),
  /** SETUP-BULK-1 (D-1188): its play was put on it after it had closed — said beside the play. False for a trade with none. */
  setup_named_after_close: z.boolean(),
})
export type TradeLine = z.infer<typeof TradeLineSchema>
