import { z } from 'zod'

import type { DraftView } from '../ai/evening.ts'
import { StoredDayFactsSchema, type DayFacts } from './day-facts.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema, MinorAmountSchema } from './primitives.ts'
import { FlagSchema } from './setup.ts'

// The facts' schemas live in `day-facts.ts` (moved whole for v2, CTX-1); every name is still read from here.
export * from './day-facts.ts'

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
 *   stop both (`data-integrity-reviewer`). `DayReviewSnapshotSchema.facts` is the union of every version written
 *   (`StoredDayFactsSchema`).
 */
export const REVIEW_ANSWER_MAX = 120

/** One line, at most 120 characters, no space at either end — and it may be empty: an answer he did not give. */
export const ReviewAnswerSchema = z
  .string()
  .max(REVIEW_ANSWER_MAX)
  .refine((text) => text === text.trim() && !/[\0\n\r]/.test(text), 'expected one line with no space at either end')

export const DisciplineSchema = z.int().min(1).max(5)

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
  /**
   * 1: the answer was saved exactly as the day's newest evening draft wrote it (AI-1C, migration 0049, D-828) — set by
   * the server on every save, never by the page. 0 on every review before 0049, and in a backup taken before it.
   */
  best_from_draft: FlagSchema.default(0),
  mistake_from_draft: FlagSchema.default(0),
  tomorrow_from_draft: FlagSchema.default(0),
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
    facts: StoredDayFactsSchema,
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
  /** Claude's evening draft of this day, the newest kept (AI-1C, D-827); null when none was made. */
  readonly draft: DraftView | null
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
