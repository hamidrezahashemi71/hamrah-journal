import { z } from 'zod'

import { CARD_KINDS, CardKindIdSchema, kindRecordedFrom } from '../card-kinds/index.ts'
import { CardRefSchema } from '../card-ref/ref.ts'
import { assertAuthorship, AUTHORSHIP_PAYLOAD } from './card-authorship.ts'
import { KIND_CONDITIONAL_COLUMNS } from './card-kind-columns.ts'
import { assertLegHasItsPyramid, assertPriceHasItsInstrument, assertStopOnLosingSide } from './card-rules.ts'
import { assertExcursionIsWhole, EXCURSION_PAYLOAD } from './excursion-facts.ts'
import { EntryTypeSchema } from './entry-type.ts'
import { assertNestingIsWhole, ATTACHMENT_PAYLOAD, LIVE_PAYLOAD } from './live-facts.ts'
import { assertTextFits, TEXT_PAYLOAD } from './card-text.ts'
import { assertExitPriceHasItsScale, EXIT_FACT_PAYLOAD } from './exit-facts.ts'
import { ExitWhySchema } from './exit-why.ts'
import { assertHypoIsWhole, MISSED_PAYLOAD } from './missed-facts.ts'
import { assertPlanBuildIsWhole, GRADE_PAYLOAD, PLAN_BUILD_PAYLOAD } from './plan-rules.ts'
import { assertPlanMarks, PLAN_MARKS_PAYLOAD } from './plan-marks.ts'
import {
  BrokerTimeSchema,
  DirectionSchema,
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
  PlanSourceSchema,
  RiskInputModeSchema,
  RiskPctBpSchema,
  ScaledPriceSchema,
  StopSourceSchema,
  SymbolSchema,
  TimeframeSchema,
  VolumeLotsSchema,
} from './primitives.ts'
import { LegIndexSchema, PyramidIdSchema } from './pyramid-facts.ts'
import { SCENARIO_PAYLOAD } from './scenario.ts'
import { FlagSchema } from './setup.ts'
import { TicketSchema } from './terminal.ts'
import { ChecklistAnswersSchema, MistakeTagsSchema, OrderTypeSchema, PlanAdherenceSchema, PositionTicketSchema, SetupIdSchema } from './trade-review.ts'

/**
 * The `cards` row, field for field with SPEC.md §3.
 *
 * The columns as the table holds them, with the kind-dependent ones nullable — and then the
 * two kind-conditional CHECK constraints from §3 applied on top:
 *
 *   CHECK ( (kind =  'RESULT' AND profit_minor >= 0 AND loss_minor >= 0)
 *        OR (kind <> 'RESULT' AND profit_minor IS NULL AND loss_minor IS NULL) )
 *   CHECK ( kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL )
 *
 * Those rules are not restated here. They are *read off the registry*: a column belongs to a
 * kind exactly when that kind's payload schema declares it, and the payload schema also says
 * whether it may be null. So a fifth card kind needs no edit in this file — which is the
 * whole point of ARCHITECTURE.md §3, applied to the row shape as well as to the UI.
 *
 * Note there is no `hashtag` column — the hashtag is a fixed rendering of `kind`, declared
 * in the registry (SPEC.md §3).
 */
export const CardRowSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  /** The LOCAL journal day, from the user's own clock — not a UTC date. */
  day: LocalDaySchema,
  kind: CardKindIdSchema,
  occurred_at: IsoInstantSchema,
  timeframe: TimeframeSchema.nullable(),
  body: z.string(),
  profit_minor: MinorAmountSchema.nonnegative().nullable(),
  loss_minor: MinorAmountSchema.nonnegative().nullable(),

  /**
   * The position — migration 0002, and the columns `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 gives to
   * `#trade` and `#plan` alike: intended on one, actual on the other.
   *
   * **Every one carries `.default(null)`, and that is load-bearing rather than tidy.** This is a
   * `strictObject`, so without a default each key is *required* — and a backup's `journal.json`
   * holds rows written by whatever schema was current when it was taken. A backup from before
   * today would simply stop parsing, and D-074's restore validates the whole file before touching
   * anything, so the failure mode is the worst one a backup has: *"the backup you are restoring
   * because something went wrong is itself refused."* Since 14d a week of them is always on disk,
   * so the default is what makes a column added later mean `null` for everything written before it.
   */
  symbol: SymbolSchema.nullable().default(null),
  direction: DirectionSchema.nullable().default(null),
  entry_price_scaled: ScaledPriceSchema.nullable().default(null),
  stop_price_scaled: ScaledPriceSchema.nullable().default(null),
  target_price_scaled: ScaledPriceSchema.nullable().default(null),
  volume_lots_hundredths: VolumeLotsSchema.nullable().default(null),
  risk_input_mode: RiskInputModeSchema.nullable().default(null),
  /** The risk he *asked for*. What is actually risked is derived from the volume, never stored. */
  risk_pct_bp: RiskPctBpSchema.nullable().default(null),
  /**
   * The derived balance at the instant the card was saved (Part 3 §14). Written once, on create.
   *
   * **Not a departure from D-003.** D-003 forbids caching a value that is a function of current
   * state; this stores an *input* that was current then and is not current now. Recomputing the
   * risk percentage against today's balance would report a figure that was never true — a plan
   * made at $10,000 with 1% risk reads 0.83% once the account reaches $12,000, and nobody chose
   * that number.
   *
   * Signed, unlike `profit_minor`: a prop account can be taken below zero, and refusing to save
   * the card that did it would be the wrong answer.
   */
  balance_at_plan_minor: MinorAmountSchema.nullable().default(null),

  /**
   * Both exist because their CHECKs are kind-conditional and SQLite cannot add one of those by
   * `ALTER`: leaving them out would have cost a second full rebuild of `cards`, which is the cascade
   * hazard run a second time. Each reaches a kind's payload schema in one line when its reader lands —
   * `from_plan_card_id` on `#trade` in 11c′, and **`plan_source` on `#plan` on day 18, with the fill**.
   * The rule below still forces each to `null` on every kind that does not declare it.
   */
  plan_source: PlanSourceSchema.nullable().default(null),
  from_plan_card_id: IdSchema.nullable().default(null),
  /**
   * **The `#trade` a `#result` settles** — 0014, day 23B-1c. The column behind the registry's `settles`, which
   * until 0014 was a declaration with nothing standing behind it. Many results may settle one trade (a partial
   * close is one `#result` per closing deal). `SET NULL` on a permanent delete of the trade: a result carries
   * money, and a cascade would move the balance. Written once, by the day sync (`NEVER_UPDATED`).
   */
  settles_card_id: IdSchema.nullable().default(null),
  /** When he deleted it, with its offset; null while he has not (0007, D-218). Only the soft delete writes it. */
  deleted_at: IsoInstantSchema.nullable().default(null),

  /**
   * **The MetaTrader object this card was filled from**, carrying its namespace — `null` when it was
   * written by hand, which is every card in the journal before day 18 (0008, D-233).
   *
   * Which kinds may hold one is the registry's to say, through `filledFromTerminal`, so the rule below
   * forces it to `null` on every other kind. What stops one execution being counted twice is not this
   * column but the partial unique index over `(account_id, kind, mt5_ticket)` (D-235).
   */
  mt5_ticket: TicketSchema.nullable().default(null),

  /**
   * **What the broker charged, and what its clock said** — migration 0012, day 21B; a `#result` carries its
   * exit deal's own since 0014. Which kinds may is the registry's to say, and the rule below enforces it.
   *
   * Signed and zero-permitting: a commission is negative, a swap he pays is negative, and every
   * intraday deal he has carries a swap of exactly nothing. Kept apart from `profit_minor` because a
   * `#result`'s figure is the net one (D-223) and Net R needs the two separately
   * (`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §1.6).
   */
  commission_minor: MinorAmountSchema.nullable().default(null),
  swap_minor: MinorAmountSchema.nullable().default(null),
  /** The broker's wall clock, verbatim, with no offset — `occurred_at` is the instant (D-276). */
  mt5_broker_time: BrokerTimeSchema.nullable().default(null),
  /**
   * **A deposit (+) or a withdrawal (−)** — 0015, the `#balance` kind's only money (23B-4). Kept out of
   * `profit_minor`/`loss_minor`, which are a result's: it moves the balance and never P/L (D-340).
   */
  amount_minor: MinorAmountSchema.nullable().default(null),
  /**
   * **A `#trade`'s stops beyond the one risk reads** — 0017, day 23C-2 (Addendum A). "Stop when set" stays in
   * `stop_price_scaled`; these say who saw it set and when, and hold the two stops that are shown and never used for
   * risk. Written by the day sync only, blank-only (`card-stops.ts`); no form or route may send them.
   */
  stop_source: StopSourceSchema.nullable().default(null),
  stop_set_broker_time: BrokerTimeSchema.nullable().default(null),
  startup_stop_scaled: ScaledPriceSchema.nullable().default(null),
  startup_target_scaled: ScaledPriceSchema.nullable().default(null),
  close_stop_scaled: ScaledPriceSchema.nullable().default(null),
  close_target_scaled: ScaledPriceSchema.nullable().default(null),
  /**
   * **Which pyramid a `#trade` is a leg of** — 0021, 5L-B2 (Addendum B §7). `pyramid_id` is the `DEAL:` ticket of the
   * pyramid's first leg's opening deal; `leg_index` is 1 for that leg, 2 for the first add. Proposed by the day sync
   * from MetaTrader's deals (`shared/pyramids.ts`) and **his to correct**: unlike every other broker fact here, both
   * are in the patch. Both or neither.
   */
  pyramid_id: PyramidIdSchema.nullable().default(null),
  leg_index: LegIndexSchema.nullable().default(null),
  /** **How a `#trade` was taken, the position behind it** — 0023 (his decisions, `trade-review.ts`) — **and its opening order's type**, 0069 (the broker's, `order-type.ts`). */
  setup_id: SetupIdSchema.nullable().default(null),
  checklist_answers: ChecklistAnswersSchema.nullable().default(null),
  plan_adherence: PlanAdherenceSchema.nullable().default(null),
  mistake_tags: MistakeTagsSchema.nullable().default(null),
  mt5_position_ticket: PositionTicketSchema.nullable().default(null), order_type: OrderTypeSchema.nullable().default(null),
  ...SCENARIO_PAYLOAD, // a #plan's either/or group, its label, the #analysis it was drawn from — 0030 (`scenario.ts`)
  ...EXIT_FACT_PAYLOAD, // a #result's exit, as its closing deal said it — 0024 (`exit-facts.ts`)
  ...EXCURSION_PAYLOAD, // how far a closed #trade went for and against him — 0026 (`excursion-facts.ts`)
  ...AUTHORSHIP_PAYLOAD, // who wrote an #analysis or a #note, and where a pasted one came from — 0025 (`card-authorship.ts`)

  /** ★ — 0036, FIELD-1D. Common to every kind, his alone: not a card edit (no `updated_at`), never in a patch (D-594). 0/1 as the table holds it, as a setup's flag (`FlagSchema`). */
  starred: FlagSchema.default(0),

  /** GREEN-3 (0043): a #plan's entry mechanism, a #result's exit as he gives it (D-682), a #plan he missed and what it would have done. */
  entry_type: EntryTypeSchema.nullable().default(null),
  exit_why: ExitWhySchema.nullable().default(null),
  ...MISSED_PAYLOAD,
  /** PLAN-3 (0051): a #plan's or #trade's grade; what a built #plan was derived from, and its rules (`plan-rules.ts`). */
  ...GRADE_PAYLOAD,
  ...PLAN_BUILD_PAYLOAD,
  /** BRK-1 (0054): the symbol an #analysis reads, when the journal can know it — his to change (D-871). */
  analysis_symbol: SymbolSchema.nullable().default(null),
  /** LIVE-1 (0057): a #live's trade and the revision it was born from; any card's place under another (`live-facts.ts`). */
  ...LIVE_PAYLOAD,
  ...ATTACHMENT_PAYLOAD,
  /** READ-1's marks (0058) and NOTE-1A's paragraphs (0066): how the text is drawn, beside it (`card-text.ts`). */
  ...TEXT_PAYLOAD,
  /** PLAN-LINES-1 (0065, D-961): «نمایش روی چارت», his mark for «Hamrah Prep» to draw a #plan — presentation, as ★. */
  show_on_chart: FlagSchema.default(0),
  /** NOTE-1B (0067, D-975): its reference id, `N-7K3QM` — written once by `createCard`, never by a form. Null only in an older backup. */
  ref: CardRefSchema.nullable().default(null),
  ...PLAN_MARKS_PAYLOAD, // UX-8 (0068, D-978): a #plan's «تریگر زد» and its automatic 1R target (`plan-marks.ts`)

  /** Position within its day. Not constrained by the DB; non-negative by construction. */
  sort_index: z.int().nonnegative(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

export const CardSchema = CardRowSchema.superRefine((row, ctx) => {
  const payloadShape = CARD_KINDS[row.kind].schema.shape
  const columns: Record<string, unknown> = row

  // The kind's own payload schema judges the columns it declares — including whether each
  // may be null. RESULT requires its two money columns; ANALYSIS allows a null timeframe.
  const declared = Object.keys(payloadShape)
  const payload = Object.fromEntries(declared.map((key) => [key, columns[key]]))
  const parsed = CARD_KINDS[row.kind].schema.safeParse(payload)
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message })
    }
  }

  // A column the kind does not declare must be NULL, exactly as the CHECK says.
  for (const column of KIND_CONDITIONAL_COLUMNS) {
    if (!declared.includes(column) && columns[column] !== null) {
      ctx.addIssue({
        code: 'custom',
        path: [column],
        message: `a ${row.kind} card carries no ${column}`,
      })
    }
  }

  assertStopOnLosingSide(row, ctx)
  assertPriceHasItsInstrument(row, ctx)
  assertLegHasItsPyramid(row, ctx)
  assertExitPriceHasItsScale(row, ctx)
  assertAuthorship(row, ctx)
  assertExcursionIsWhole(row, ctx)
  assertHypoIsWhole(row, ctx)
  assertPlanBuildIsWhole(row, ctx)
  assertNestingIsWhole(row, ctx)
  assertPlanMarks(row, ctx, kindRecordedFrom(row.kind) !== null) // «نمایش روی چارت» only on a #plan (0065, D-961); AUTO_1R is 1R (0068)
  if (row.ref !== null && !row.ref.startsWith(`${CARD_KINDS[row.kind].refLetter}-`)) ctx.addIssue({ code: 'custom', path: ['ref'], message: `a ${row.kind} card's reference id starts with ${CARD_KINDS[row.kind].refLetter}-` })
  assertTextFits(row, ctx)
})

export type Card = z.infer<typeof CardSchema>
