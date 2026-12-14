import { z } from 'zod'

import {
  BrokerTimeSchema, IdSchema, MinorAmountSchema, ScaledPriceSchema, StopSourceSchema, TicketSchema, TimeframeSchema,
} from '../schemas/primitives.ts'
import { EXCURSION_PAYLOAD } from '../schemas/excursion-facts.ts'
import { GRADE_PAYLOAD } from '../schemas/plan-rules.ts'
import { LegIndexSchema, PyramidIdSchema } from '../schemas/pyramid-facts.ts'
import { ChecklistAnswersSchema, MistakeTagsSchema, OrderTypeSchema, PlanAdherenceSchema, PositionTicketSchema, SetupIdSchema } from '../schemas/trade-review.ts'
import { TYPED_RISK_PAYLOAD } from '../schemas/typed-risk.ts'
import { POSITION_COLUMNS } from './position.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The entry itself. What was taken and why — never what it earned; that is a RESULT.
 *
 * ## The position columns come from `position.ts`
 *
 * `PHASE2_PLAN_CARD_SPEC.md` Part 2 §10 gives `#trade` and `#plan` **identical** fields — actual
 * on a trade, intended on a plan — and that symmetry is what makes the later question ("did I do
 * what I said I would?") answerable at all. §10 says the two schemas must not drift; 11b wrote the
 * list out here with a comment saying so, and 11c replaced the comment with one shared
 * declaration, which is the version that cannot drift. Every note about why each column is
 * nullable moved there with it.
 *
 * ## What Part 5 says about this kind specifically
 *
 * *A trade is what happened.* Entry is the fill, stop is what was actually set, volume is what was
 * actually sent — four facts, not four choices, so **the volume is typed and the risk is
 * computed**. That is a fact about the form, not about this schema: the columns are the same ones
 * a plan carries, and the difference lives in which of them `TradeForm` renders as inputs.
 *
 * ## `from_plan_card_id` — declared on 11c′, and enforced the same day
 *
 * The plan this trade was recorded from (Part 2 §9). Until 11c′ it was deliberately **not** declared,
 * which under D-015's rule forced it NULL on every row and kept D-091's rule unreachable; a test
 * asserted the absence so that declaring it would go red at the moment the enforcement became due.
 * It did, and the enforcement arrived with it:
 *
 * - **the kind it may point at is `linkedFrom`** below, read by `link.ts` — never PLAN written out
 *   anywhere else;
 * - **the plan must be in the same account**, which a CHECK cannot see and `link.ts` refuses;
 * - **write-once**: absent from `UpdateCardInputSchema` and from the repository's UPDATE, like
 *   `balance_at_plan_minor` (D-087). A patch can never re-point a trade at a different plan, and
 *   editing the trade's notes cannot strip it;
 * - `ON DELETE SET NULL` in the DDL: deleting a plan never takes the executed trade with it.
 *
 * Not in `POSITION_COLUMNS`, because the symmetry that list holds is between what a plan intended
 * and what a trade did. The link is the one thing that is asymmetric by nature — it points from the
 * trade to the plan, never back.
 */
export const TradePayloadSchema = z.strictObject({
  body: z.string(),
  timeframe: TimeframeSchema.nullable(),
  ...POSITION_COLUMNS,
  from_plan_card_id: IdSchema.nullable().default(null),
  /**
   * **The deal this trade was filled from** — `DEAL:<n>`, and declared here because
   * `filledFromTerminal` below is no longer empty (D-254's rule: a kind declares the column exactly
   * when that list is non-empty, held by `index.test.ts`).
   *
   * Write-once, in the two places D-087 requires: `NEVER_UPDATED` in the repository and the update
   * input's omit list, which it already shares with a `#plan`'s. A patch can never move a ticket
   * from one card to another, because that would let one execution be counted twice without ever
   * inserting a row (D-255).
   *
   * No column records *that* it was filled, the way a plan's `plan_source` does: a `DEAL:` prefix is
   * only ever written at the connector boundary, so the ticket is its own evidence.
   */
  mt5_ticket: TicketSchema.nullable().default(null),
  /**
   * **What the broker charged, and what its clock said** — migration 0012, day 21B.
   *
   * Signed and zero-permitting: a commission is negative, and every intraday deal he has carries a
   * swap of exactly nothing. Stored **separately from `profit_minor`** because a `#result`'s figure is
   * the net one (D-223), and Net R is `(gross − costs) ÷ initial risk` — a journal that only ever kept
   * the net cannot tell the two apart afterwards, which is why every expectancy figure is optimistic
   * until these exist (`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §1.6).
   *
   * **Read from the deal, never computed.** There is no rate and no per-lot constant anywhere in this
   * repo: the owner's own "7 USD per lot per side" holds at 0.01 lot on gold by rounding and nowhere
   * else, and he has withdrawn it (D-278).
   *
   * There is no `fee`: it is zero on every deal his broker has charged, and `shared/trade-fill.ts`
   * refuses one rather than keeping a column nothing reads (D-281).
   */
  commission_minor: MinorAmountSchema.nullable().default(null),
  swap_minor: MinorAmountSchema.nullable().default(null),
  /**
   * The broker's wall clock, verbatim and with **no offset on it**, beside the instant `occurred_at`
   * derives from it (D-276). Not an instant: no zone is claimed, because the connector measured none.
   * `day` is never derived from either (§6's date banner).
   */
  mt5_broker_time: BrokerTimeSchema.nullable().default(null),
  /**
   * **Where "stop when set" came from, and the two stops that are never risk** — 0017, day 23C-2 (Addendum A, D-375).
   *
   * "Stop when set" is `stop_price_scaled` above, the one risk and R:R read. `stop_source` says who saw it set (the
   * opening order, the recorder, or this terminal's log) and `stop_set_broker_time` when, on the broker's clock;
   * "minutes without a stop" is derived from it on display, never stored. "Seen at startup" and "at close" are shown
   * under their own labels and **no risk is computed from them**: a stop moved to break-even would otherwise record a
   * trade that risked nothing (D-299). Written by the day sync only, blank-only; no form or route may send them.
   */
  stop_source: StopSourceSchema.nullable().default(null),
  stop_set_broker_time: BrokerTimeSchema.nullable().default(null),
  startup_stop_scaled: ScaledPriceSchema.nullable().default(null),
  startup_target_scaled: ScaledPriceSchema.nullable().default(null),
  close_stop_scaled: ScaledPriceSchema.nullable().default(null),
  close_target_scaled: ScaledPriceSchema.nullable().default(null),
  /**
   * **The pyramid this trade is a leg of, and which leg** — 0021, 5L-B2 (Addendum B §7). Derived from MetaTrader's
   * deals by the day sync and shown as a proposal; he may correct either, in the sync's preview or in this form, so
   * neither is write-once. A trade he typed by hand has none until he says so.
   */
  pyramid_id: PyramidIdSchema.nullable().default(null),
  leg_index: LegIndexSchema.nullable().default(null),
  /**
   * **How the trade was taken — his decisions, every one advisory** (0023, session 6; `schemas/trade-review.ts`). The
   * setup with its version, that setup's entry checklist, "did I follow my plan?", and his mistakes. Null is "not
   * answered", never "no". They ride the form's ordinary PATCH, and none is in `BLANK_FILL_COLUMNS` or the stop fill,
   * held by a guard test. **One exception, his ruling of 2026-10-13 (D-536):** the write that links a trade to a plan
   * gives it the plan's `setup_id` when it names none (`inheritPlanSetup`) — so a trade the recorder writes from his
   * plan's order holds the plan's setup, and still none of the other three.
   */
  setup_id: SetupIdSchema.nullable().default(null),
  checklist_answers: ChecklistAnswersSchema.nullable().default(null),
  plan_adherence: PlanAdherenceSchema.nullable().default(null),
  mistake_tags: MistakeTagsSchema.nullable().default(null),
  /**
   * **The position the opening deal opened** — `POSITION:<n>`, a broker fact (0023; owner's ruling, 2026-10-11). What
   * lets a guard alert, which names a position, be found for this card; the alert still references no card (D-390).
   * Written once by the sync, from the deal — at the insert, or into a blank. No form or patch may send it.
   */
  mt5_position_ticket: PositionTicketSchema.nullable().default(null),
  /**
   * **How far the closed position went for him and against him** — 0026, EXIT-PRICE part 2 (`schemas/excursion-facts.ts`).
   * Two price levels read from M1 bars after the last exit, the average price it was closed at, and the timeframe.
   * Written once by the sync or the recording, into blanks; no form or patch may send them, and nothing about money
   * or R reads them.
   */
  ...EXCURSION_PAYLOAD,
  /**
   * **The grade of the plan it was taken from** (PLAN-3, 0051, D-837): copied when the trade is linked to its plan, into
   * a blank, once (`inheritPlanGrade`) — so STATS-1's "are my A's better than my C's?" reads the grade the plan had
   * when it was acted on, never one changed after the outcome was known. Null on a trade with no graded plan.
   */
  ...GRADE_PAYLOAD,
  /**
   * **How the order that opened it was placed** — MARKET, STOP or LIMIT (0069, GREEN-4, `schemas/order-type.ts`).
   * MetaTrader's, from the same day read as the deal: written by the sync at the insert or into a blank by a later read
   * of that day; no form or patch may send it. Null — and nothing on the card — when it was not read.
   */
  order_type: OrderTypeSchema.nullable().default(null),
  /**
   * **A risk he typed afterwards, and its moment** (0071, PLAYS-1C, `schemas/typed-risk.ts`) — for a closed trade with no
   * R, once, final after a 15-second undo; kept apart from every R a recorded stop gives. His press on «تکمیل داده‌ها»
   * (`card-risk-typed.ts`), never a form's or a patch's; nothing on the card shows it.
   */
  ...TYPED_RISK_PAYLOAD,
})

export const tradeKind = {
  id: 'TRADE',
  hashtag: '#trade',
  refLetter: 'T',
  label: 'Trade',
  bodyLabel: 'notes',
  accent: 'kind-trade',
  schema: TradePayloadSchema,
  hasImages: true,
  entry: 'form',
  writing: 'form',
  /** An execution is one execution: a second card would hold its ticket and count its costs twice. */
  copy: 'never',
  priceAlert: 'none',
  reminder: 'none',
  lesson: 'none',
  madeUnder: 'none',
  duplicate: 'none',
  whilePaused: 'written',
  moves: 'never',
  scenario: 'none',
  breakout: 'at-entry',
  /**
   * **Its own commission and swap move the balance** (R-b, owner's ruling, D-312). They are money that left the
   * account at the entry, and a `#result` carries only its exit deal's net, so without these the derived
   * balance and the broker's would differ by every entry commission. A trade typed by hand has none recorded,
   * and moves nothing.
   */
  balanceTerms: [
    { column: 'commission_minor', sign: 1, whenAbsent: 'not-recorded' },
    { column: 'swap_minor', sign: 1, whenAbsent: 'not-recorded' },
  ],
  /**
   * **The same costs are the day's P/L** (D-332: a day's loss includes its entry commission). The cost of trading
   * is trading's, never a balance operation's, so both lists hold it (D-340).
   */
  pnlTerms: [
    { column: 'commission_minor', sign: 1, whenAbsent: 'not-recorded' },
    { column: 'swap_minor', sign: 1, whenAbsent: 'not-recorded' },
  ],
  /** A trade is recorded from a plan — the one link in the lifecycle that is a column (Part 2 §9). */
  linkedFrom: 'PLAN',
  settles: null,
  drawnFrom: null,
  liveOf: null,
  /** **His edit of an open trade is filed as a #live** (LIVE-1) — the position is what happens in MetaTrader. */
  annotated: 'live-while-open',
  /** **Holden's five questions, once, after it opens** (SMB7-B) — asked of what actually happens in MetaTrader. */
  contextAsk: 'after-open',
  /**
   * **The opening deal, since day 21.** `history_deals_get` joined the connector's allow-list in the
   * same session, so `DEAL:` finally has something behind it (D-237 deferred it to exactly here).
   *
   * Only the **opening** half of a position: the closing deal fills a `#result`, which claims `DEAL` on the
   * other side (23B-1c). That is why `shared/trade-fill.ts` refuses an `OUT` deal by name rather than
   * quietly taking it.
   */
  filledFromTerminal: [{ namespace: 'DEAL', side: 'opening' }],
} as const satisfies CardKindDefinition

export type TradePayload = z.infer<typeof TradePayloadSchema>
