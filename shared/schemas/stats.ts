import { z } from 'zod'

import { MISTAKE_IDS } from '../mistakes/index.ts'
import { IdSchema, LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { BreakoutsSchema, CaptureSchema, ProcessSchema, SkillsSchema, SpeedSchema, VersusSchema } from './stats-blocks.ts'
import { ExpectancySchema, HypoPlayRowSchema, MainTagRowSchema, PlayAfterCloseRowSchema, PlayRowSchema, RollingSchema, WinLossSchema } from './stats-expectancy.ts'
import { CapUseSchema, DailyPointSchema, OutcomesSchema, TradeLineSchema, WinRateSchema } from './stats-layout.ts'
import { AmountSchema, CountSchema, MoneyRSchema } from './stats-figures.ts'

export { AmountSchema, MoneyRSchema, STATS_MIN_N, type Amount, type MoneyR } from './stats-figures.ts'

/**
 * **The statistics page's report — STATS-1A** (D-893 … D-897). Computed on every read from ANALYTICS-1's datasets and
 * stored nowhere. Its rules are this file's shape:
 *
 * - **Dollars lead, R follows (RESEARCH_RULES R5, the brief's amendment E).** An R figure exists only in an object that
 *   holds its money — the `r_hundredths` of a `MoneyR` beside the net it was measured from, over the same trades; since
 *   STATS-1C also an expectancy's interval beside its mean, and a ratio's R beside its money ratio (`net_hundredths`).
 *   `report.test.ts` walks the schema and the report for an R anywhere else.
 * - **Every figure carries its n.** A cell under `STATS_MIN_N` trades is listed apart (`small`) and drawn with its n and
 *   «نمونه کم» only (UI_DESIGN_SYSTEM §6; the owner's ruling R2 of 2026-11-02).
 * - **Absence is null, never 0** — no R where no trade had a stop, no profit factor with no loss to divide by.
 * - **One account, one mode, one actor**: WORK and SIM, his rows and the mechanical player's, are never in one report.
 *   «مکانیکی در برابر من» (STATS-1B) sets the two side by side, each read and checked alone — never one figure.
 *
 * The figures (`MoneyR`, `Amount`, `STATS_MIN_N`) are `stats-figures.ts`'s; STATS-1B's six blocks `stats-blocks.ts`'s.
 */
const Count = CountSchema

export const DIMENSIONS = ['setup', 'entry_type', 'entry_mood', 'session', 'plan_age', 'since_loss', 'trade_no', 'exit_reason', 'after_peak', 'order_type'] as const
export const DimensionSchema = z.enum(DIMENSIONS)
export type Dimension = z.infer<typeof DimensionSchema>

/** The play dimension's one cell for the trades whose play was named after they closed (D-1188) — never in their play's cell. */
export const AFTER_CLOSE = 'AFTER_CLOSE'

/** One cell: a dimension, its value (null: not said), and its trades. `key` is the value as the dataset spells it, or a bucket. */
export const CellSchema = z.strictObject({ dimension: DimensionSchema, key: z.string().nullable(), amount: AmountSchema })
export type Cell = z.infer<typeof CellSchema>

export const ExecutionSchema = z.strictObject({
  trades_n: Count,
  from_plan_n: Count,
  adherence: z.strictObject({ yes: Count, partly: Count, no: Count, unanswered: Count }),
  /** Per close: by his rule (`EXITS_BY_RULE`), any other reason, and a close with no reason read. */
  exits: z.strictObject({ closes_n: Count, by_plan_n: Count, other_n: Count, unread_n: Count, by_reason: z.array(z.strictObject({ reason: z.string(), n: z.int().positive() })) }),
  /** Trades that filled under at least one sizing-panel row, and the rows counted. */
  gated_n: Count,
  gate_rows_n: Count,
  mistakes_n: Count,
  /** Tags per trade in hundredths; null with no trade. */
  mistakes_per_trade_hundredths: z.int().nonnegative().nullable(),
  setup_outside_n: Count,
  /** The trades whose setup lock was read — `setup_outside_n` of how many. */
  setup_known_n: Count,
})
export type Execution = z.infer<typeof ExecutionSchema>

export const MistakeRowSchema = z.strictObject({ tag: z.enum(MISTAKE_IDS), amount: AmountSchema })

/**
 * One day of the curve. `equity_low_minor` is the day's lowest equity the MAE readings allow (the owner's ruling R1):
 * null when a position of the day lacks a reading or spans the day's start or end; `bound` when positions overlapped,
 * so their worst moves were added — the worst case of their readings, not a moment seen.
 */
export const EquityPointSchema = z.strictObject({
  day: LocalDaySchema,
  balance_minor: MinorAmountSchema,
  equity_low_minor: MinorAmountSchema.nullable(),
  bound: z.boolean(),
  peak_minor: MinorAmountSchema,
  r31_floor_minor: MinorAmountSchema.nullable(),
  r30_floor_minor: MinorAmountSchema.nullable(),
})
export type EquityPoint = z.infer<typeof EquityPointSchema>

export const EquitySchema = z.strictObject({
  points: z.array(EquityPointSchema),
  /** Gross win ÷ gross loss in hundredths, over `n` closed trades; null with no loss. */
  profit_factor: z.strictObject({ hundredths: z.int().nonnegative().nullable(), n: Count, gross_win_minor: MinorAmountSchema, gross_loss_minor: MinorAmountSchema }),
  /** The largest fall of closed P/L from a peak, in close order: its money and R, and % of the balance at the peak. */
  max_drawdown: z.strictObject({ fall: MoneyRSchema, n: z.int().positive(), bp: z.int().nonnegative().nullable(), from_day: LocalDaySchema, to_day: LocalDaySchema }).nullable(),
  losing_streak: z.strictObject({ n: z.int().positive(), total: MoneyRSchema }).nullable(),
  worst_day: z.strictObject({ day: LocalDaySchema, total: MoneyRSchema }).nullable(),
})
export type Equity = z.infer<typeof EquitySchema>

export const MissedSchema = z.strictObject({ n: Count, target: Count, stop: Count, neither: Count, ambiguous: Count, unread: Count })

export const StatsReportSchema = z.strictObject({
  account_id: IdSchema,
  mode: z.enum(['WORK', 'SIM']),
  actor: z.enum(['OWNER', 'MECHANICAL']),
  currency: z.string(),
  from: LocalDaySchema,
  to: LocalDaySchema,
  closed_n: Count,
  open_n: Count,
  execution: ExecutionSchema,
  /** n ≥ STATS_MIN_N, net > 0, best first — «چه چیزی کار می‌کند». */
  works: z.array(CellSchema),
  /** n ≥ STATS_MIN_N, net ≤ 0, worst first — «چه چیزی هزینه داشت». */
  costs: z.array(CellSchema),
  /** Every registry tag, a trade in each of its tags' rows. */
  mistakes: z.array(MistakeRowSchema),
  /** Every cell under STATS_MIN_N trades — its n only is drawn. */
  small: z.array(CellSchema),
  equity: EquitySchema,
  missed: MissedSchema,
  // STATS-1B (D-905 … D-907) — the six places part 1 held, in the page's order.
  process: ProcessSchema,
  skills: SkillsSchema,
  breakouts: BreakoutsSchema,
  capture: CaptureSchema,
  /** «مکانیکی در برابر من» — null outside a SIM account in a live pair with the mechanical player. */
  versus: VersusSchema.nullable(),
  speed: SpeedSchema,
  // STATS-1C group A (D-986): R completeness — `stats-expectancy.ts`.
  /** The range's expectancy with its interval; null with no closed trade. */
  expectancy: ExpectancySchema.nullable(),
  /**
   * PLAYS-1C (D-1003): the same figure over the closed trades with no recorded R whose risk he typed afterwards — their
   * R the typed one — and over them alone; never in `expectancy`, a play, a window or a day. Null with none.
   */
  typed_later: ExpectancySchema.nullable(),
  win_loss: WinLossSchema,
  rolling: RollingSchema,
  /**
   * One row per play — a setup's NAME since PLAY-1A (D-991), its versions under it — «بدون ستاپ» and never-tagged
   * included — of the trades whose play was named at trade time: Σ n with `plays_after_close` = closed_n. By net, the most first.
   */
  plays: z.array(PlayRowSchema),
  /** The closed trades whose play was named after they closed, by play (SETUP-BULK-1, D-1188); `[]` with none. */
  plays_after_close: z.array(PlayAfterCloseRowSchema),
  /** «Main» by his own tags (HOUG-1, D-1027) — the figure; the page draws it once item 3's block is built (queued). */
  main_tags: z.array(MainTagRowSchema),
  // STATS-1C group B (D-987): the page's layout — `stats-layout.ts`.
  win_rate: WinRateSchema,
  caps: z.strictObject({ daily: CapUseSchema, total: CapUseSchema }),
  /** One point per range day with a row, in day order. */
  daily: z.array(DailyPointSchema),
  outcomes: OutcomesSchema,
  /** The range's closed trades, newest first. */
  trades: z.array(TradeLineSchema),
  // PLAY-1A (D-994): the range's MISSED plans per play — hypothetical, apart from every figure above.
  /** One row per play the missed plans name, «بدون ستاپ» and never-tagged included — Σ n = missed.n. Most first. */
  missed_plays: z.array(HypoPlayRowSchema),
})
export type StatsReport = z.infer<typeof StatsReportSchema>

export const StatsRangeSchema = z.strictObject({ from: LocalDaySchema, to: LocalDaySchema })

/** «ذخیرهٔ CSV»: written to the folder he picked; no folder picked; or refused, with the exporter's sentence. */
export const CsvAnswerSchema = z.union([
  z.strictObject({ ok: z.literal(true), folder: z.string(), rows: z.record(z.string(), Count) }),
  z.strictObject({ ok: z.literal(false), picked: z.literal(false) }),
  z.strictObject({ ok: z.literal(false), picked: z.literal(true), error: z.string() }),
])
export type CsvAnswer = z.infer<typeof CsvAnswerSchema>

/** The weekly «خروجی برای AI»: the range's day packages and its `stats.md` folder, each relative to the export folder. */
export type StatsExportAnswer =
  | { readonly ok: true; readonly stats: string; readonly written: readonly string[]; readonly skipped: readonly string[] }
  | { readonly ok: false; readonly error: string }
