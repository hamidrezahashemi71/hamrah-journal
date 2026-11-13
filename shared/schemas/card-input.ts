import { z } from 'zod'

import { CARD_KINDS } from '../card-kinds/index.ts'
import type { COPY_ORIGIN_COLUMNS } from './card-authorship.ts'
import { CardRowSchema } from './card.ts'
import { refuseOtherWritingIn } from './card-text.ts'
import type { EXCURSION_COLUMNS } from './excursion-facts.ts'
import type { EXIT_FACT_COLUMNS } from './exit-facts.ts'
import { NESTING } from './live-facts.ts'
import type { MISSED_COLUMNS } from './missed-facts.ts'
import type { PLAN_BUILD_COLUMNS } from './plan-rules.ts'
import { patchOf } from './patch.ts'
import { ReminderInputSchema } from './reminder.ts'

/**
 * **What a client may SEND**, as against what the table holds — `card.ts` is the row, this is the
 * request body.
 *
 * Split out on day 18 when `plan_source` joined `mt5_ticket` as write-once and `card.ts` went two lines
 * past the ~250 rule. The seam was already there in the file: everything here is derived from
 * `CardRowSchema` by subtraction, and every comment below is about a column the **server** owns rather
 * than about what the column means.
 */

/**
 * **A `#trade`'s stop provenance and its two shown-only stops are the day sync's alone** (0017, day 23C-2, D-375) —
 * absent from the create AND the patch, and from the repository's UPDATE (`NEVER_UPDATED`). A client that could send
 * `stop_source: 'RECORDER'` could stamp a stop he typed as one the recorder saw, which is the one thing the column
 * exists to tell apart. Unlike the costs, the one-card fill does not write them either: provenance is the point.
 */
export const SYNC_ONLY_STOP_COLUMNS = [
  'stop_source', 'stop_set_broker_time', 'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled',
] as const

/**
 * A card created by a request: none of the six, nor the position behind it (0023), nor a result's exit facts (0024) —
 * only the day sync writes them — nor where a card was copied from (0025), which only the paste does, nor a trade's
 * excursion (0026), which only the read after its last exit does.
 */
export const NO_RECORDED_STOPS = {
  stop_source: null, stop_set_broker_time: null, startup_stop_scaled: null,
  startup_target_scaled: null, close_stop_scaled: null, close_target_scaled: null, mt5_position_ticket: null,
  exit_price_scaled: null, exit_price_scale: null, exit_reason: null, closed_volume_lots_hundredths: null, order_type: null,
  copied_from_account: null, copied_from_day: null,
  mfe_price_scaled: null, mae_price_scaled: null, avg_exit_price_scaled: null, excursion_timeframe: null,
  scenario_group_id: null, // a plan joins a group through the scenario route, after it exists (0030)
  missed_at: null, hypo_outcome: null, hypo_at: null, // a plan is marked missed by its own press, after it exists (0043)
} as const satisfies Record<
  | (typeof SYNC_ONLY_STOP_COLUMNS)[number] | 'mt5_position_ticket' | 'scenario_group_id' | (typeof EXIT_FACT_COLUMNS)[number] | 'order_type'
  | (typeof COPY_ORIGIN_COLUMNS)[number] | (typeof EXCURSION_COLUMNS)[number] | (typeof MISSED_COLUMNS)[number], null
>

/**
 * **A `#result`'s exit facts are MetaTrader's alone** (0024, D-460) — absent from the create and the patch, and from
 * the repository's UPDATE. The price, its scale and the reason are what the closing deal said; a request that could
 * send them could put another deal's price beside this deal's ticket.
 */
const EXIT_FACTS = {
  exit_price_scaled: true, exit_price_scale: true, exit_reason: true, closed_volume_lots_hundredths: true,
} as const satisfies Record<(typeof EXIT_FACT_COLUMNS)[number], true>

/**
 * **Where a pasted card was copied from is the paste's to write** (0025, D-468) — absent from the create and the
 * patch, and from the repository's UPDATE. A request that could send it could say a card he typed was copied.
 */
const COPY_ORIGIN = {
  copied_from_account: true, copied_from_day: true,
} as const satisfies Record<(typeof COPY_ORIGIN_COLUMNS)[number], true>

/**
 * **A `#trade`'s excursion is MetaTrader's alone** (0026, D-475) — absent from the create and the patch, and from the
 * repository's UPDATE. It is a reading of the broker's bars; a request that could send it could put a figure no bar
 * ever held beside the trade's ticket.
 */
const EXCURSION = {
  mfe_price_scaled: true, mae_price_scaled: true, avg_exit_price_scaled: true, excursion_timeframe: true,
} as const satisfies Record<(typeof EXCURSION_COLUMNS)[number], true>

/**
 * **Which either/or group a `#plan` is in is the scenario route's to write** (0030, PLAN-1) — absent from the create
 * and the patch, and from the repository's UPDATE. Joining a group may have to write the sibling as well, in the same
 * transaction (`scenario-group.ts`); a request that could send the id could name a group of another account's plans.
 * The label and the analysis it was drawn from are his, and ride the ordinary create and patch.
 */
const SCENARIO_GROUP = { scenario_group_id: true } as const

const SYNC_ONLY_STOPS = { stop_source: true, stop_set_broker_time: true, startup_stop_scaled: true, startup_target_scaled: true, close_stop_scaled: true,
  close_target_scaled: true } as const satisfies Record<(typeof SYNC_ONLY_STOP_COLUMNS)[number], true>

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
/**
 * **A #note's «یادآور», saved with the card** (FIELD-1C, plan dialog Q4, D-590): one request, one transaction — the card
 * and its reminder are written together or not at all. Absent leaves the card's reminder as it is; null ends it
 * («انجام شد», kept); a reminder sets it. Refused on a kind the registry does not offer it for (`offersReminder`).
 * Not a column: the route takes it out before the card is written.
 */
const CARD_REMINDER = { reminder: ReminderInputSchema.nullable().optional() }

/**
 * **★ is not in a card's body** (FIELD-1D, D-594): one click on its own route, and not a card edit — no `updated_at`.
 * Out of the create and the patch alike, so no save of the form can set or clear it; the repository's UPDATE leaves the
 * column out too, so that is not a property of who calls (D-087).
 */
const STAR = { starred: true, show_on_chart: true, triggered_at: true } as const // and «نمایش روی چارت» (0065) and «تریگر زد» (0068), as ★'s; his marks left with NOTE-1A — an editor kind's save sends them (`card-text.ts`, D-965)

/** **«از دست رفت» is its own press** (0043, GREEN-3): out of the create and the patch, as ★ is (`missed-facts.ts`). */
const MISSED = { missed_at: true, hypo_outcome: true, hypo_at: true } as const satisfies Record<(typeof MISSED_COLUMNS)[number], true>

/**
 * **What «ساخت #plan» derived is written once, with the plan** (0051, PLAN-3): on the create, out of the patch and of the
 * repository's UPDATE. A patch that could rewrite the derivation could make a figure he typed read as the pack's.
 */
const PLAN_BUILD = {
  plan_sources: true, invalidation_kind: true, invalidation_level_scaled: true, at_1r_action: true, leg2_condition: true, exit_by_minute: true,
} as const satisfies Record<(typeof PLAN_BUILD_COLUMNS)[number], true>

export { NESTING_COLUMNS } from './live-facts.ts' // out of the create, the patch and the UPDATE (LIVE-1, `live-facts.ts`)
export const CreateCardInputSchema = CardRowSchema.omit({
  id: true, ref: true, // and its reference id (0067, D-975): written once by `createCard`, never by a form or a route
  sort_index: true,
  created_at: true,
  updated_at: true,
  balance_at_plan_minor: true,
  deleted_at: true,
  /**
   * **No form or route sets a result's trade** (0014, 23B-1c; `data-integrity-reviewer`). Only the day sync writes
   * it, through the repository, from 23B-1d — which must ship the permanent-delete dialog's count of settling
   * results with it (D-334). Accepted here, a client could create the link today and a delete would sever it
   * with no sentence saying so. The schema is strict, so a body that sends it is refused.
   */
  settles_card_id: true,
  /** The position behind a `#trade`, and how its opening order was placed, are the broker's facts, written by the sync alone (0023, 0069) — as the stops are. */
  mt5_position_ticket: true, order_type: true,
  ...SCENARIO_GROUP,
  ...SYNC_ONLY_STOPS,
  ...EXIT_FACTS,
  ...COPY_ORIGIN,
  ...EXCURSION,
  ...STAR,
  ...MISSED,
  ...NESTING,
}).partial({
  day: true,
  occurred_at: true,
  timeframe: true,
  body: true,
  profit_minor: true,
  loss_minor: true,
}).extend(CARD_REMINDER).refine((input) => (input.grade ?? null) === null || CARD_KINDS[input.kind].linkedFrom === null, {
  // A trade's grade is its plan's, copied once at the link (PLAN-3, D-837) — never sent: an outcome is never graded after it.
  path: ['grade'],
  message: 'a card linked to a plan takes its grade from the plan',
}).superRefine((input, ctx) => { // a kind with no form — the sync's (#balance, 23B-4) or the journal's (#live, LIVE-1): never sent
  const { entry } = CARD_KINDS[input.kind]
  if (entry !== 'form') ctx.addIssue({ code: 'custom', path: ['kind'], message: entry === 'sync-only' ? 'this kind is written by a sync only' : 'this kind is made by the journal from an edit, never written from a form' })
  refuseOtherWritingIn(input, ctx) // marks or paragraphs on a kind the editor does not write (NOTE-1A)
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
  id: true, ref: true, trigger_required: true, // an identity (D-975), and a prep plan's need of its trigger, written at its create (D-978)
  kind: true,
  account_id: true,
  sort_index: true,
  created_at: true,
  updated_at: true,
  balance_at_plan_minor: true,
  deleted_at: true,
  from_plan_card_id: true,
  /** Write-once for the same reason as `from_plan_card_id` (0014, 23B-1c): the day sync sets it, never a patch. */
  settles_card_id: true,
  /**
   * Write-once for the link's reason, and a sharper one. The ticket says which execution this card is
   * about, and it is what the double-fill index keys on: a patch that moved it would let one execution
   * be counted twice without ever inserting a row. The repository's UPDATE leaves the column out too,
   * so the guarantee is not a property of who calls (D-087).
   */
  mt5_ticket: true,
  /**
   * Write-once with the ticket, and for the same reason one step further on (`data-integrity-reviewer`,
   * day 18). `plan.ts` gives this column one job: *"a later review cannot tell an intention he typed
   * from one the terminal supplied without it."* Patchable, it does the opposite — a `PATCH` could
   * stamp `OPEN_POSITION` onto a card the terminal never touched, or clear it from one it did and leave
   * `plan_source` null beside a non-null `mt5_ticket`, which no CHECK forbids. Nothing in the app sends
   * it; that is the caller-property argument D-087 rejects, made about provenance.
   */
  plan_source: true,
  /**
   * **Write-once with the ticket, for the same reason** (day 21B). These three are what the terminal
   * said: what it charged, what it financed, and what its clock read. A `PATCH` that could change them
   * would let a card keep a deal's ticket while carrying another deal's costs — evidence and provenance
   * pulled apart, in the columns Net R is computed from. The repository's UPDATE leaves them out too,
   * so the guarantee is not a property of who calls (D-087, D-255).
   *
   * He can still correct a *typed* trade: these columns are null on one, and nothing in the form sends
   * them. What he cannot do is edit what MetaTrader reported, which is the point.
   */
  commission_minor: true,
  swap_minor: true,
  mt5_broker_time: true,
  /** Write-once with the ticket it belongs to (0023): which position this card's deal opened, and how its order was placed (0069), are never his to edit. */
  mt5_position_ticket: true, order_type: true,
  ...SCENARIO_GROUP,
  ...SYNC_ONLY_STOPS,
  ...EXIT_FACTS,
  ...COPY_ORIGIN,
  ...EXCURSION,
  ...STAR,
  ...MISSED,
  ...PLAN_BUILD,
  ...NESTING,
})).extend(CARD_REMINDER)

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
