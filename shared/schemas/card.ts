import { z } from 'zod'

import { CARD_KINDS, CardKindIdSchema } from '../card-kinds/index.ts'
import { assertPriceHasItsInstrument, assertStopOnLosingSide } from './card-rules.ts'
import {
  DirectionSchema,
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
import { patchOf } from './patch.ts'
import { TicketSchema } from './terminal.ts'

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
  'mt5_ticket',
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
  deleted_at: true,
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
 * property of the callers, which is the argument D-087 rejects. `patchOf` strips the row's defaults (D-139).
 */
export const UpdateCardInputSchema = patchOf(CardRowSchema.omit({
  id: true,
  kind: true,
  account_id: true,
  sort_index: true,
  created_at: true,
  updated_at: true,
  balance_at_plan_minor: true,
  deleted_at: true,
  from_plan_card_id: true,
  /**
   * Write-once for the link's reason, and a sharper one. The ticket says which execution this card is
   * about, and it is what the double-fill index keys on: a patch that moved it would let one execution
   * be counted twice without ever inserting a row. The repository's UPDATE leaves the column out too,
   * so the guarantee is not a property of who calls (D-087).
   */
  mt5_ticket: true,
}))

export type Card = z.infer<typeof CardSchema>

/**
 * **The type of what a client SENDS — `z.input`, not `z.infer`.**
 *
 * The two diverged the moment the position columns took `.default(null)`: on the way *out* of the
 * parser every one of them is present, which is exactly what the create route wants, and on the
 * way *in* every one is optional, which is what a form posting four fields actually sends. This
 * schema's whole job is to describe the request body, so it is the input side that carries its name.
 */
export type CreateCardInput = z.input<typeof CreateCardInputSchema>
export type UpdateCardInput = z.infer<typeof UpdateCardInputSchema>
