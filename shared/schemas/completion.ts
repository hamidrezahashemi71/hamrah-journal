import { z } from 'zod'

import { CardKindIdSchema } from '../card-kinds/index.ts'
import { R_MISSING_CAUSES } from '../r-basis.ts'
import { DirectionSchema, IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **«تکمیل داده‌ها» — the cards of a range with no play** (PLAYS-1B item 1, his brief and Q1 of 2026-11-13; D-996). Read
 * on every visit from the analytics datasets — the figures «آمار» and the export show — joined to the cards a press
 * settles (`untaggedOf`); stored nowhere.
 */

/**
 * **What became of the row's card**, in the words its own card or the day's review says it: a trade still `OPEN` or
 * `CLOSED` (its net beside it); a plan `OPEN`, `FILLED` (a trade recorded from it), `NOT_TAKEN` (its other alternative
 * was), `NOT_FILLED` (closed by the broker), `WITHDRAWN` (he set it aside, or the morning sweep did), `MISSED`, and
 * since 0077 (UX-11A1) `EXPIRED` (its time ran out) and `LAPSED` (it closed by itself), since 0079 (PLAN-CANCEL-1A)
 * `STRUCTURAL` (its structural cancel was touched).
 */
export const COMPLETION_STATES = ['OPEN', 'CLOSED', 'FILLED', 'NOT_TAKEN', 'NOT_FILLED', 'WITHDRAWN', 'MISSED', 'EXPIRED', 'LAPSED', 'STRUCTURAL'] as const
export const CompletionStateSchema = z.enum(COMPLETION_STATES)
export type CompletionState = z.infer<typeof CompletionStateSchema>

/** A price as the export prints it — at the instrument's own scale, digit for digit (P1), never a float. */
const PriceTextSchema = z.string().regex(/^\d+(?:\.\d+)?$/)

/**
 * **One row — enough to recognise the card** (his brief): its day and time, its kind, side and symbol, its entry, what
 * became of it (a closed trade's net), and its plan's text — for a trade the plan it was recorded from, for a plan its
 * own; the first line only, `''` when there is none.
 */
export const CompletionRowSchema = z.strictObject({
  card_id: IdSchema,
  kind: CardKindIdSchema,
  journal_day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  direction: DirectionSchema.nullable(),
  symbol: z.string().min(1).nullable(),
  entry: PriceTextSchema.nullable(),
  state: CompletionStateSchema,
  net_minor: z.int().nullable(),
  plan_text: z.string(),
})
export type CompletionRow = z.infer<typeof CompletionRowSchema>

/**
 * **A closed trade with no R from a stop, and why** (PLAYS-1C, D-1001, D-1002) — the second section. The facts the play
 * rows show, its net, the cause (`r_missing`), and — once he typed one — the risk, the R it gives (`r_typed`) and the
 * moment he typed it (the card's own: the export carries no `risk_typed_at`).
 */
export const NoRRowSchema = z.strictObject({
  card_id: IdSchema,
  journal_day: LocalDaySchema,
  occurred_at: IsoInstantSchema,
  direction: DirectionSchema.nullable(),
  symbol: z.string().min(1).nullable(),
  entry: PriceTextSchema.nullable(),
  net_minor: z.int(),
  cause: z.enum(R_MISSING_CAUSES),
  typed: z.strictObject({ risk_minor: z.int().positive(), r_hundredths: z.int(), at: IsoInstantSchema }).nullable(),
})
export type NoRRow = z.infer<typeof NoRRowSchema>

/** The range, the account's currency (the unit of every `net_minor`), and its rows oldest first — their count is what remains. */
export const CompletionSchema = z.strictObject({
  account_id: IdSchema,
  currency: z.string().min(1),
  from: LocalDaySchema,
  to: LocalDaySchema,
  plays: z.array(CompletionRowSchema),
  /** PLAYS-1C: the range's closed trades with no R from a stop, oldest first — typed or not (`NoRRowSchema`). */
  no_r: z.array(NoRRowSchema),
})
export type Completion = z.infer<typeof CompletionSchema>
