import { z } from 'zod'

import { MISTAKE_IDS } from '../mistakes/index.ts'
import { AlertLevelSchema } from './alert-event.ts'
import { ContextNoteSchema, DayContextValueSchema } from './day-context.ts'
import { MoodNoteSchema, MoodSchema } from './day-mood.ts'
import { LevelKindSchema, LevelPriceScaleSchema } from './level-move.ts'
import { BrokerTimeSchema, DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, MinorAmountSchema, ScaledPriceSchema, SymbolSchema, UtcInstantSchema } from './primitives.ts'
import { SetupIdSchema } from './setup.ts'
import { PropFactSchema } from './prop-fact.ts'
import { PlanAdherenceSchema } from './trade-review.ts'

/**
 * **A day's computed facts, as the daily review freezes them** — moved out of `day-review.ts` whole, unchanged, when
 * version 2 needed room beside version 1 (CTX-1). The rules of their shape are that file's header: every figure with
 * its `n`, absence `null`, integers only, and **a version bump adds a schema beside the old one, never replaces it**.
 *
 * - **v1** (DAY-REVIEW-1, D-541): every snapshot taken before CTX-1. Parsed on every read and in every backup, forever.
 * - **v2** (CTX-1, D-562): v1 and the day's context — every call he made, in order, and the one it ended on.
 * - **v3** (WRAP-2, D-566): v2 and whether it was a news day — «روز خبر: CPI 16:00» — as the calendar read it then.
 * - **v4** (STOP-HIST-1, D-572): v3 and, on each trade, its stop and target moves as the card showed them then.
 * - **v5** (FIELD-1F, D-617): v4 and the day's moods — every one he set, in order — «حال و هوا: آرام ← عجول».
 * - **v6** (PROP-1, D-648): v5 and the prop firm's limits in force that day, with the most each alert saw of them.
 */
export { PropFactSchema, type PropFact } from './prop-fact.ts'

export const DAY_FACTS_VERSION = 6

const Count = z.int().nonnegative()

/** Whose analysis a plan was drawn from: his own, an AI's (named when the card names one), or no analysis at all. */
export const AnalysisSourceSchema = z.discriminatedUnion('how', [
  z.strictObject({ how: z.literal('none') }),
  z.strictObject({ how: z.literal('own') }),
  z.strictObject({ how: z.literal('ai'), source_id: IdSchema.nullable(), name: z.string().nullable() }),
])
export type AnalysisSource = z.infer<typeof AnalysisSourceSchema>

/** `none`: the trade names no setup, or its setup has no checklist — there was nothing to answer. */
export const ChecklistStateSchema = z.enum(['complete', 'incomplete', 'unanswered', 'none'])
export type ChecklistState = z.infer<typeof ChecklistStateSchema>

/** One position: a `#trade` card. A pyramid's legs are positions of their own, and each is a row. */
export const TradeFactSchema = z.strictObject({
  card_id: IdSchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  pyramid_id: z.string().nullable(),
  leg_index: z.int().nullable(),
  /** `open`: no card settles it yet. Its net and R are then null — not zero. */
  state: z.enum(['open', 'closed']),
  net_minor: MinorAmountSchema.nullable(),
  r_hundredths: z.int().nullable(),
  mfe_r_hundredths: z.int().nullable(),
  mae_r_hundredths: z.int().nullable(),
  exit_efficiency_bp: z.int().nullable(),
  /** The setup it is read under — its own, or its pyramid's first leg's. `NONE` is his decision "no setup". */
  setup_id: SetupIdSchema.nullable(),
  setup_inherited: z.boolean(),
  checklist: ChecklistStateSchema,
  /** Null: he has not answered "followed my plan?" — never read as no. */
  adherence: PlanAdherenceSchema.nullable(),
  mistake_tags: z.array(z.enum(MISTAKE_IDS)),
  has_reason: z.boolean(),
  from_plan: z.boolean(),
  analysis_source: AnalysisSourceSchema,
  /** Whether it was opened inside his allowed hours. Null: he has set no hours. */
  in_window: z.boolean().nullable(),
})
export type TradeFact = z.infer<typeof TradeFactSchema>

export const PlanStateSchema = z.enum(['filled', 'not_taken', 'closed', 'open'])
/** What became of a filled plan's trade. `not_read`: a close whose reason MetaTrader was never asked for. */
export const PlanOutcomeSchema = z.enum(['target', 'stop', 'other', 'mixed', 'open', 'not_read'])
export type PlanState = z.infer<typeof PlanStateSchema>
export type PlanOutcome = z.infer<typeof PlanOutcomeSchema>

export const PlanFactSchema = z.strictObject({
  card_id: IdSchema,
  occurred_at: IsoInstantSchema,
  symbol: SymbolSchema.nullable(),
  direction: DirectionSchema.nullable(),
  group_id: IdSchema.nullable(),
  label: z.string().nullable(),
  state: PlanStateSchema,
  /** Null unless it filled. */
  outcome: PlanOutcomeSchema.nullable(),
  analysis_source: AnalysisSourceSchema,
})
export type PlanFact = z.infer<typeof PlanFactSchema>

/** The "analysis accuracy" row, one per source: of the plans drawn from it, how many filled, and what they came to. */
export const SourceAccuracySchema = z.strictObject({
  source: AnalysisSourceSchema,
  plans_n: Count,
  filled_n: Count,
  target_n: Count,
  stop_n: Count,
  /** Filled, and neither a clean target nor a clean stop: other, mixed, still open, or not read. */
  undecided_n: Count,
})

export const AlertCountSchema = z.strictObject({
  rule: z.string(),
  level: AlertLevelSchema,
  n: z.int().positive(),
  first_broker_time: BrokerTimeSchema,
  last_broker_time: BrokerTimeSchema,
})

export const DayFactsV1Schema = z.strictObject({
  facts_version: z.literal(1),
  day: LocalDaySchema,
  trades: z.strictObject({
    n: Count,
    closed_n: Count,
    /** The closed trades' net, summed; null when none is closed. */
    net_minor: MinorAmountSchema.nullable(),
    /** The sum of R over the `r_n` trades that have one; null when none has. */
    r_sum_hundredths: z.int().nullable(),
    r_n: Count,
    rows: z.array(TradeFactSchema),
  }),
  process: z.strictObject({
    n: Count,
    setup_named_n: Count,
    checklist: z.strictObject({ complete: Count, incomplete: Count, unanswered: Count, none: Count }),
    adherence: z.strictObject({ yes: Count, partly: Count, no: Count, unanswered: Count }),
    mistakes: z.array(z.strictObject({ tag: z.enum(MISTAKE_IDS), n: z.int().positive() })),
    without_reason_n: Count,
  }),
  /** **Only what was logged.** Every figure is lifted from a row the guard wrote; one it did not write is null. */
  risk: z.strictObject({
    profit_lock: z
      .strictObject({ trigger_day_pnl_minor: MinorAmountSchema, peak_day_pnl_minor: MinorAmountSchema, last_day_pnl_minor: MinorAmountSchema })
      .nullable(),
    alerts_n: Count,
    alerts: z.array(AlertCountSchema),
    balance_at_day_start_minor: MinorAmountSchema.nullable(),
    daily_budget_minor: MinorAmountSchema.nullable(),
    /** The most of the budget an alert saw used, and the most open risk one saw — each from the alerts that fired. */
    budget_used_max_minor: MinorAmountSchema.nullable(),
    open_risk_max_minor: MinorAmountSchema.nullable(),
  }),
  plans: z.strictObject({
    n: Count,
    filled_n: Count,
    not_taken_n: Count,
    closed_n: Count,
    open_n: Count,
    rows: z.array(PlanFactSchema),
    by_source: z.array(SourceAccuracySchema),
  }),
  time: z.strictObject({
    /** His allowed hours as minutes of his own day; null when he has set none. */
    window: z.strictObject({ from_minute: z.int(), to_minute: z.int() }).nullable(),
    inside_n: Count,
    outside_n: Count,
  }),
})
export type DayFactsV1 = z.infer<typeof DayFactsV1Schema>

/** One call of the day, as the snapshot keeps it: what, when, and his reason. */
export const ContextCallFactSchema = z.strictObject({ context: DayContextValueSchema, set_at: IsoInstantSchema, note: ContextNoteSchema })

/** v2: v1 and the day's context. `final` is the last call, or null — the day was never given one. */
export const DayFactsV2Schema = z.strictObject({
  ...DayFactsV1Schema.shape,
  facts_version: z.literal(2),
  context: z.strictObject({ changes: z.array(ContextCallFactSchema), final: DayContextValueSchema.nullable() }),
})
export type DayFactsV2 = z.infer<typeof DayFactsV2Schema>

/** A high-impact release of the day on the account's currencies, not set aside: its name, currency, and his time. */
export const NewsEventFactSchema = z.strictObject({ name: z.string().min(1).max(120), currency: z.string().regex(/^[A-Z]{3}$/), at: IsoInstantSchema })

/**
 * The day's news as the calendar read it when the snapshot was taken. `unknown` — no calendar covered the day — is
 * never said as "no news": `known` with no event is that.
 */
export const NewsFactSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('unknown') }),
  z.strictObject({ state: z.literal('known'), events: z.array(NewsEventFactSchema) }),
])
export type NewsFact = z.infer<typeof NewsFactSchema>

/** v3: v2 and the day's news. */
export const DayFactsV3Schema = z.strictObject({
  ...DayFactsV2Schema.shape,
  facts_version: z.literal(3),
  news: NewsFactSchema,
})
export type DayFactsV3 = z.infer<typeof DayFactsV3Schema>

/**
 * One step of a position's stop or target after its initial value (STOP-HIST-1): the level, at its own scale, and the
 * broker's minute it moved — or `gap`, a move only the pair at close knows of, with no time. Null price: removed.
 */
export const LevelMoveFactSchema = z.strictObject({
  level: LevelKindSchema,
  broker_time: BrokerTimeSchema.nullable(),
  price_scaled: ScaledPriceSchema.nullable(),
  price_scale: LevelPriceScaleSchema,
  widened: z.boolean(),
  gap: z.boolean(),
})
export type LevelMoveFact = z.infer<typeof LevelMoveFactSchema>

/** v4's row: v1's and the moves, SL steps then TP steps, each in time order. Empty when the level never moved. */
export const TradeFactV4Schema = z.strictObject({ ...TradeFactSchema.shape, moves: z.array(LevelMoveFactSchema) })
export type TradeFactV4 = z.infer<typeof TradeFactV4Schema>

/** v4: v3 with each trade's stop and target moves. */
export const DayFactsV4Schema = z.strictObject({
  ...DayFactsV3Schema.shape,
  facts_version: z.literal(4),
  trades: z.strictObject({ ...DayFactsV1Schema.shape.trades.shape, rows: z.array(TradeFactV4Schema) }),
})
export type DayFactsV4 = z.infer<typeof DayFactsV4Schema>

/** One mood of the day, as the snapshot keeps it: which, when (UTC, as stored), and his note. */
export const MoodFactSchema = z.strictObject({ mood: MoodSchema, at: UtcInstantSchema, note: MoodNoteSchema.nullable() })
export type MoodFact = z.infer<typeof MoodFactSchema>

/** v5: v4 and the day's moods, in the order set — empty when he set none («ثبت نشده»). */
export const DayFactsV5Schema = z.strictObject({
  ...DayFactsV4Schema.shape,
  facts_version: z.literal(5),
  mood: z.strictObject({ changes: z.array(MoodFactSchema) }),
})
export type DayFactsV5 = z.infer<typeof DayFactsV5Schema>

/** v6: v5 and the prop firm's limits. */
export const DayFactsSchema = z.strictObject({
  ...DayFactsV5Schema.shape,
  facts_version: z.literal(DAY_FACTS_VERSION),
  prop: PropFactSchema,
})
export type DayFacts = z.infer<typeof DayFactsSchema>

/** Whatever a stored snapshot holds: every version ever written, told apart by `facts_version`. */
export const StoredDayFactsSchema = z.discriminatedUnion('facts_version', [DayFactsV1Schema, DayFactsV2Schema, DayFactsV3Schema, DayFactsV4Schema, DayFactsV5Schema, DayFactsSchema])
export type StoredDayFacts = z.infer<typeof StoredDayFactsSchema>
