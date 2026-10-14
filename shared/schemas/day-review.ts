import { z } from 'zod'

import { MISTAKE_IDS } from '../mistakes/index.ts'
import { AlertLevelSchema } from './alert-event.ts'
import { BrokerTimeSchema, DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema, MinorAmountSchema, SymbolSchema } from './primitives.ts'
import { SetupIdSchema } from './setup.ts'
import { PlanAdherenceSchema } from './trade-review.ts'

/**
 * **The daily review** (DAY-REVIEW-1, migration 0031, D-541): one stored row per account per day — his three answers
 * and an optional rating — and beside it the day's computed facts, frozen as a snapshot.
 *
 * ## The facts are the AI layer's only input, so their shape is strict and versioned
 *
 * - **Every figure carries its `n`.** A sum of R over three trades and over thirty are not the same statement, and
 *   nothing here draws a rate or a pattern from one day.
 * - **Absence is `null`, never zero** (`shared/no-absence-as-zero.test.ts`). A trade with no stop when set has no R;
 *   a budget the guard never logged was not measured. The screen says «ثبت نشده» (§59 question 6); the file says `null`.
 * - **Integers only**: money in minor units, R in hundredths, efficiency in basis points — as on the cards.
 * - **`facts_version`** is bumped when a key changes its meaning. A snapshot is never rewritten to a newer shape: it is
 *   what was computed then, by the build named beside it. **So a bump ADDS a schema beside this one and never replaces
 *   it**: every stored row is parsed on every read and in every backup, and a version this file no longer knows would
 *   stop both (`data-integrity-reviewer`). `DayReviewSnapshotSchema.facts` becomes the union of every version written.
 */
export const DAY_FACTS_VERSION = 1
export const REVIEW_ANSWER_MAX = 120

const Count = z.int().nonnegative()

/** One line, at most 120 characters, no space at either end — and it may be empty: an answer he did not give. */
export const ReviewAnswerSchema = z
  .string()
  .max(REVIEW_ANSWER_MAX)
  .refine((text) => text === text.trim() && !/[\0\n\r]/.test(text), 'expected one line with no space at either end')

export const DisciplineSchema = z.int().min(1).max(5)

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

export const DayFactsSchema = z.strictObject({
  facts_version: z.literal(DAY_FACTS_VERSION),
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
export type DayFacts = z.infer<typeof DayFactsSchema>

export const DayReviewSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  day: LocalDaySchema,
  best: ReviewAnswerSchema,
  mistake: ReviewAnswerSchema,
  tomorrow: ReviewAnswerSchema,
  discipline: DisciplineSchema.nullable(),
  tomorrow_seen_at: IsoInstantSchema.nullable(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})
export type DayReview = z.infer<typeof DayReviewSchema>

/** What his form sends: the three answers and the rating. Everything else is the server's. */
export const DayReviewAnswersSchema = DayReviewSchema.pick({ best: true, mistake: true, tomorrow: true, discipline: true })
export type DayReviewAnswers = z.infer<typeof DayReviewAnswersSchema>

export const DayReviewSnapshotSchema = z
  .strictObject({
    id: IdSchema,
    review_id: IdSchema,
    taken_at: IsoInstantSchema,
    /** The commit of the build that computed it; null when the process could not read one. */
    app_commit: z.string().regex(/^[0-9a-f]{40}$/).nullable(),
    journal_minor: MinorAmountSchema,
    mt5_minor: MinorAmountSchema,
    facts: DayFactsSchema,
  })
  .refine((snapshot) => snapshot.journal_minor === snapshot.mt5_minor, { message: 'a snapshot is of a reconciled journal', path: ['mt5_minor'] })
export type DayReviewSnapshot = z.infer<typeof DayReviewSnapshotSchema>

/** Why a day's review is not offered. Nothing is written while one of these stands. */
export const ReviewRefusalSchema = z.discriminatedUnion('reason', [
  z.strictObject({ reason: z.literal('day-not-ended') }),
  z.strictObject({ reason: z.literal('clock-unknown') }),
  z.strictObject({ reason: z.literal('not-reconciled'), difference_minor: MinorAmountSchema }),
  z.strictObject({ reason: z.literal('cannot-reconcile'), detail: z.string() }),
])
export type ReviewRefusal = z.infer<typeof ReviewRefusalSchema>

/** A day's review as the day shows it — what `GET …/days/:day` answers, with no read of MetaTrader. */
export interface DayReviewView {
  readonly review: DayReview | null
  /** The review's current snapshot: its newest. */
  readonly snapshot: DayReviewSnapshot | null
  readonly snapshots_n: number
  /** The frozen facts no longer equal the facts as they compute now: a card of the day was edited since. */
  readonly changed_after_review: boolean
  /** Whether the broker's day of this date is over, by the journal's own measurement of its clock; null: not known. */
  readonly ended: boolean | null
  /** What the review before this one set for "tomorrow" — read beside this one, to answer "did I do it?". */
  readonly previous_tomorrow: { readonly day: string; readonly text: string } | null
}

/** The gate, and the computed facts when it is open. Nothing is written by asking. */
export type DayReviewPreview = { readonly offered: true; readonly facts: DayFacts } | { readonly offered: false; readonly refusal: ReviewRefusal }

/** «یک کار برای فردا», carried to the day he has opened. */
export interface CarryOver {
  readonly review_id: string
  readonly day: string
  readonly text: string
}

/** What became of an AI export: where each day went (relative to the export folder), and the days with no card. */
export type ExportAnswer =
  | { readonly ok: true; readonly written: readonly string[]; readonly skipped: readonly string[] }
  | { readonly ok: false; readonly error: string }

/** A write's answer: the review as it now stands, and what became of the export that follows every save. */
export type DayReviewWritten = DayReviewView & { readonly export: ExportAnswer }

/** One day (`from` = `to`) or a range, both ends included. */
export const ExportRangeSchema = z.strictObject({ from: LocalDaySchema, to: LocalDaySchema })

/** «باز کردن پوشه» (D-544): a day's package folder, or — `null` — the account's folder that holds every day of a range. */
export const OpenFolderSchema = z.strictObject({ day: LocalDaySchema.nullable() })

export type OpenFolderAnswer = { readonly ok: true } | { readonly ok: false; readonly error: string }
