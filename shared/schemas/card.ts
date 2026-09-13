import { z } from 'zod'

import { CARD_KINDS, CardKindIdSchema } from '../card-kinds/index.ts'
import {
  DirectionSchema,
  type Direction,
  IdSchema,
  IsoInstantSchema,
  LocalDaySchema,
  MinorAmountSchema,
  PlanSourceSchema,
  RiskInputModeSchema,
  RiskPctBpSchema,
  ScaledPriceSchema,
  SymbolSchema,
  TimeframeSchema,
  VolumeLotsSchema,
} from './primitives.ts'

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
   * because something went wrong is itself refused."*
   *
   * There happens to be no such file on disk right now — `data/backups/` is empty, and the
   * `backup/` folder at the repo root is a hand-made copy of `data/`, not an app backup. That is
   * luck, not a reason: the next backup he takes is one migration away from being the old one.
   * The default is what makes a column added later mean `null` for everything written before it.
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
   * Declared by **no** card kind today, so the rule below forces both to `null` on every row.
   *
   * The columns exist because their CHECKs are kind-conditional and SQLite cannot add one of
   * those by `ALTER`: leaving them out would have cost a second full rebuild of `cards`, which is
   * the cascade hazard run a second time. 11c gives them to a kind's payload schema in one line
   * each, and nothing here changes.
   */
  plan_source: PlanSourceSchema.nullable().default(null),
  from_plan_card_id: IdSchema.nullable().default(null),

  /** Position within its day. Not constrained by the DB; non-negative by construction. */
  sort_index: z.int().nonnegative(),
  created_at: IsoInstantSchema,
  updated_at: IsoInstantSchema,
})

/**
 * The columns whose legality depends on the kind. Everything else is common to every card.
 * If a fifth kind introduces another such column, it is added here and to that kind's
 * payload schema — nowhere else.
 */
const KIND_CONDITIONAL_COLUMNS = [
  'timeframe',
  'profit_minor',
  'loss_minor',
  'symbol',
  'direction',
  'entry_price_scaled',
  'stop_price_scaled',
  'target_price_scaled',
  'volume_lots_hundredths',
  'risk_input_mode',
  'risk_pct_bp',
  'balance_at_plan_minor',
  'plan_source',
  'from_plan_card_id',
] as const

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
})

/**
 * **A scaled integer with no instrument to scale it is not a price.**
 *
 * `439412` is 4394.12 at XAUUSD's scale of 100 and 4.39412 at a five-decimal pair's 100000. With
 * `symbol` null there is nothing to resolve it against, so the number does not merely lack a label
 * — it has no value, and every figure derived from it is a guess. The volume is in the same group
 * because `lot_step`, `min_lot` and `value_per_unit_minor` all come from the instrument row too.
 *
 * `risk_pct_bp` and `balance_at_plan_minor` are deliberately not: basis points and minor units
 * describe themselves.
 *
 * Found by `data-integrity-reviewer`; the matching DDL CHECK is in migration 0003. Like
 * `assertStopOnLosingSide`, this names no kind — it is a relationship between columns, true
 * wherever they appear, so a fifth kind that carries a position gets it at no cost.
 */
function assertPriceHasItsInstrument(
  row: {
    symbol: string | null
    entry_price_scaled: number | null
    stop_price_scaled: number | null
    target_price_scaled: number | null
    volume_lots_hundredths: number | null
  },
  ctx: z.RefinementCtx,
): void {
  if (row.symbol !== null) return

  const scaled = {
    entry_price_scaled: row.entry_price_scaled,
    stop_price_scaled: row.stop_price_scaled,
    target_price_scaled: row.target_price_scaled,
    volume_lots_hundredths: row.volume_lots_hundredths,
  }

  for (const [column, value] of Object.entries(scaled)) {
    if (value === null) continue
    ctx.addIssue({
      code: 'custom',
      path: [column],
      message: 'a price or volume needs the symbol that gives it a scale',
    })
  }
}

/**
 * **The stop is on the losing side, by definition of a stop.**
 *
 * A long stopped out *above* its entry is not an unusual trade — it is two numbers the wrong way
 * round, and every figure derived from them is then confidently wrong: the lot size, the money at
 * risk, and the R:R, because `stopDistanceScaled` takes an absolute value and cannot tell. D-082
 * recorded that this is refused "loudly at the schema, where he can see it"; until migration 0002
 * there was no schema to refuse it in.
 *
 * Written out here rather than derived from the registry, and that is not the D-015 defect it
 * looks like: **this rule names no kind.** It is a relationship between three columns, true
 * wherever all three are present, so a fifth kind that carries a position gets it for free. The
 * matching DDL CHECK in 0002 is the guarantee; this is the message that arrives first.
 *
 * Skipped while any of the three is null, so a half-filled card is not refused for being
 * half-filled.
 */
function assertStopOnLosingSide(
  row: {
    direction: Direction | null
    entry_price_scaled: number | null
    stop_price_scaled: number | null
  },
  ctx: z.RefinementCtx,
): void {
  const { direction, entry_price_scaled: entry, stop_price_scaled: stop } = row
  if (direction === null || entry === null || stop === null) return

  const long = direction === 'LONG'
  if (long ? stop < entry : stop > entry) return

  ctx.addIssue({
    code: 'custom',
    path: ['stop_price_scaled'],
    message: `a ${direction} stop must be ${long ? 'below' : 'above'} the entry`,
  })
}

/**
 * What a client may send when creating a card. The server owns the id, the sort index and the
 * timestamps; `day` and `occurred_at` default to the user's local clock if omitted (UX rule 3).
 *
 * The kind-conditional rules are deliberately NOT re-stated here — the assembled row goes
 * through `CardSchema` before it reaches SQLite, which reads them off the registry.
 *
 * `balance_at_plan_minor` is omitted for the same reason as `sort_index`: it is the server's to
 * assign. It is the *derived* balance at the moment of the save (Part 3 §14), so a client-supplied
 * one would be a number the app never computed sitting in the denominator of every risk percentage
 * that card ever shows. Written once, on create — which is why it is absent from the patch too.
 */
export const CreateCardInputSchema = CardRowSchema.omit({
  id: true,
  sort_index: true,
  created_at: true,
  updated_at: true,
  balance_at_plan_minor: true,
}).partial({
  day: true,
  occurred_at: true,
  timeframe: true,
  body: true,
  profit_minor: true,
  loss_minor: true,
})

/**
 * A patch. `account_id` is not movable — a card belongs to the account it was written in — and
 * `sort_index` is the server's to assign, like the id and the timestamps: moving a card to
 * another day puts it at the end of that day (SPEC.md §5), which is not the client's decision.
 *
 * `from_plan_card_id` is **write-once**, set when the trade is recorded and never patched (11c′).
 * A patch that could re-point a trade at a different plan would rewrite the one fact the link exists
 * to preserve — *which* intention this execution answers — and the trade's edit form, which sends no
 * link, would otherwise be one refactor away from stripping it. The repository's UPDATE leaves the
 * column out as well, so the guarantee does not depend on this schema being the only caller (D-087).
 *
 * `kind` is write-once too, from the same session (D-112). A card does not change what it is, and a
 * patchable kind was the one write path left that could break D-091 after the fact: a plan patched
 * into a note or a trade leaves every trade recorded from it pointing at something that is no longer
 * a plan — and then every backup refuses to be taken. Nothing in the app offered it; that was a
 * property of the callers, which is the argument D-087 rejects.
 */
export const UpdateCardInputSchema = CardRowSchema.omit({
  id: true,
  kind: true,
  account_id: true,
  sort_index: true,
  created_at: true,
  updated_at: true,
  balance_at_plan_minor: true,
  from_plan_card_id: true,
}).partial()

export type Card = z.infer<typeof CardSchema>

/**
 * **The type of what a client SENDS — `z.input`, not `z.infer`.**
 *
 * The two diverged the moment the position columns took `.default(null)`: on the way *out* of the
 * parser every one of them is present, which is exactly what the create route wants, and on the
 * way *in* every one is optional, which is what a form posting four fields actually sends. This
 * schema's whole job is to describe the request body, so it is the input side that carries its
 * name; the route reads the parsed output from `zValidator` and never names this type.
 */
export type CreateCardInput = z.input<typeof CreateCardInputSchema>
export type UpdateCardInput = z.infer<typeof UpdateCardInputSchema>
