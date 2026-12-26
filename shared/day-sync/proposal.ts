import type { ClockRefusal } from '../broker-clock.ts'
import type { Measurement } from '../clock-history.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Card } from '../schemas/card.ts'
import type { ReadRefusal } from '../refused-deals.ts'
import type { DeletedHolder } from '../schemas/deleted-ticket.ts'
import type { ClosedOrderState } from '../schemas/plan-closure.ts'
import type { Ticket } from '../schemas/primitives.ts'
import type { PlanLinkRow } from './plan-links.ts'
import type { Binding, FillRefusal } from '../terminal-fill.ts'
import type { TradeRefusal } from '../trade-fill.ts'

/**
 * **What one press of "Sync this day with MetaTrader" would write** (day 23A-2, HAMRAH_DAY_SYNC_SPEC §3).
 *
 * The shape the preview shows and the apply recomputes. Every row says what it would write and why, and
 * every broker fact the sync does not write is still accounted for: already in the journal, refused by name,
 * or counted as not synced yet. A row carries its kind as the registry named it — nothing here spells one.
 */

/** The columns a row writes; the server adds the ones it owns (id, day, sort index, balance, timestamps). */
export type RowColumns = Partial<Pick<
  Card,
  | 'symbol' | 'direction' | 'entry_price_scaled' | 'stop_price_scaled' | 'target_price_scaled' | 'volume_lots_hundredths'
  | 'plan_source' | 'mt5_ticket' | 'commission_minor' | 'swap_minor' | 'mt5_broker_time' | 'profit_minor' | 'loss_minor'
  | 'amount_minor' | 'pyramid_id' | 'leg_index' | 'mt5_position_ticket' | StopFillColumn
  | 'exit_price_scaled' | 'exit_price_scale' | 'exit_reason' | 'closed_volume_lots_hundredths' | 'order_type'
>> & { readonly occurred_at: string }

/**
 * A card in the journal that looks like this deal and holds no ticket. Linked only on his choice, and then
 * only its BLANK columns are filled (R-a, D-311, built 23B-1).
 */
export interface HandWrittenTwin {
  readonly card_id: string
  readonly occurred_at: string
  /** In the fingerprint: an edit to the twin between preview and apply changes what was shown. */
  readonly updated_at: string
}

/**
 * **The columns a link may fill on a hand-written card** (R-a, D-311) — each written once, empty → value, by a
 * `WHERE <col> IS NULL` guard. Nothing else on his card is ever touched by a sync: not a price, not the time,
 * not `plan_source`, whose null still truthfully says *he typed this intention* (D-323).
 */
export const BLANK_FILL_COLUMNS = ['mt5_ticket', 'from_plan_card_id', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'mt5_position_ticket'] as const
export type BlankFillColumn = (typeof BLANK_FILL_COLUMNS)[number]

/** What linking a row to its twin would do: the columns it fills, and the ones he typed that it keeps. */
export interface LinkFill {
  readonly fills: readonly BlankFillColumn[]
  /** A column he already holds a different value in — kept, and named so he knows the broker's differs. */
  readonly keeps: readonly { readonly column: BlankFillColumn; readonly typed: string | number }[]
}

/** The card he deleted that held this row's ticket (D-324) — beside the destroyed tickets it may come from (0022). */
export type { DeletedHolder }

/**
 * **The `#trade` a `#result` row settles** (23B-1d) — found by ticket only: the deal in the read that opened the same
 * position, and the trade that holds it. Never by price or time.
 *
 * - `card_id`: a live `#trade` in the journal holds the opening deal's ticket.
 * - `row_ticket`: the opening deal is a `#trade` row of this same sync, written (or linked) before the result.
 * - `opening: 'unread'`: the opening deal is in neither the journal nor this read — written without its trade.
 * - `opening: 'unrecorded'`: the opening deal is in this read, on `day`, but no `#trade` holds it — the same.
 * - `opening: 'before-opened'`: the same, on a day before `opened_on` — the initial balance holds it, so it never will.
 */
export type SettlesTarget =
  | { readonly card_id: string; readonly occurred_at: string }
  | { readonly row_ticket: Ticket }
  | { readonly opening: 'unread' }
  | { readonly opening: 'unrecorded'; readonly day: string }
  /**
   * The opening deal is in this read, on a day **before the account opened** in the journal (23B-2): its entry is inside
   * the initial balance, so no `#trade` is ever written for it and the result is written without one, ticked.
   */
  | { readonly opening: 'before-opened'; readonly day: string }

/** What a row will do when he confirms. `link` is a default for one row only: an order that is exactly his plan (`row-choice.ts`). */
export type SyncChoice = 'write' | 'link' | 'skip'

export interface SyncRow {
  /** The broker ticket the row writes — `ORDER:<n>` or `DEAL:<n>` — and the row's id in the apply. */
  readonly ticket: Ticket
  readonly kind: CardKindId
  /**
   * **The journal day the card is written on** (day 23B-2): the local day of its instant. On the day sync it is always
   * the tab (only the tab's facts become rows, §2); on "sync what's missing" each row keeps its own, and the apply
   * writes each card on it.
   */
  readonly day: string
  /** The journal's spelling of the instrument, for the preview only — a `#result` has no symbol column. Never written. */
  readonly symbol: string
  readonly columns: RowColumns
  /** The broker's own stamp, verbatim, for the preview — on a `#plan`, the order's setup time (D-313). */
  readonly broker_time: string
  /** Prices are integers at this scale; carried so the preview formats them with the scale checked. */
  readonly scale: number
  /**
   * **The broker's clock was not measured for this row's date** (23B-4, owner's ruling): the row is placed with the
   * earlier offset — before the first measurement, or between two that disagree — and the preview says so. In the
   * fingerprint, so a measurement landing between preview and confirm is a 409, never a silent re-placement.
   */
  readonly clock_assumed: boolean
  /**
   * The plan this row is recorded from: a live card already holding the ticket, or a plan row of this
   * same sync (written first, in the same transaction). Null when there is none.
   */
  readonly plan: { readonly card_id: string } | { readonly row_ticket: Ticket } | null
  /** On a row whose kind settles another — a `#result` — the trade it settles; null on every other row. */
  readonly settles: SettlesTarget | null
  readonly twin: HandWrittenTwin | null
  /**
   * What choosing `link` would fill and keep — present when `twin` is, **except on a `#result` row**, whose twin is a
   * look-alike by money or time only and may only untick it (D-310 cut the result's link fill).
   */
  readonly link: LinkFill | null
  readonly deleted: DeletedHolder | null
  /**
   * **A `#plan` he typed that this deal may have been taken from** (23B-1, D-326) — only on a row whose kind is
   * recorded from a plan, and only when no ticket names one (`plan` is null). Opt-in, never ticked by default:
   * nothing but his own two cards says they belong together. When he ticks it, it is the card's plan link.
   */
  readonly plan_twin: HandWrittenTwin | null
  /**
   * **A deposit or a withdrawal before the first trade, among opening rows that do not add up to the initial balance**
   * (23B-4, D-339's rule kept): what they sum to beside the initial balance. Such a row starts unticked — the initial
   * balance may already hold that money, and ticking it could count it twice. Null on every other row.
   */
  readonly opening_sum: { readonly sum_minor: number; readonly initial_minor: number } | null
  /**
   * **A `#plan` row for a pending order that already ended unfilled** (day 23B-5, spec §3's last row, D-313's opt-in):
   * the order's end, written as the plan's closure in the same transaction. Such a row starts unticked — a plan already
   * dead is written only if he wants the record. Null on every other row.
   */
  readonly closure: ClosureFacts | null
  /**
   * **An add** (5L-B2, Addendum B §7): a `#trade` row whose deal opened while an earlier leg was open, as the deals alone
   * say (`shared/pyramids.ts`) — named for the preview, with when the first leg opened on the broker's clock. **He can
   * refuse it**: sent back as "not an add", the card is the first leg of a pyramid of its own. Null on every other row.
   * `other_half_written`: it is one half of a two-target plan whose other half's card already holds this leg (D-1241).
   */
  readonly add: { readonly leg_index: number; readonly began_broker_time: string; readonly other_half_written?: true } | null
  /**
   * The preview's default: `write`, unless a hand-written twin may already be this deal (D-311: never a second
   * card unasked), he deleted the card that held it (D-324), or — on a `#result` — the `#trade` row it settles is
   * itself on skip, since the two travel together (23B-1d), or no `#trade` holds its opening deal although it was read
   * (`unrecorded`: written now, the link could never be made, D-335; owner's ruling, 23B-2) — then `skip`. `link`
   * only on a pending order that is exactly a plan he wrote (PLAN-1): linked to it rather than written beside it.
   */
  readonly choice: SyncChoice
}

/** How a pending order ended without filling, as the broker records it — the evidence a closure keeps. */
export interface ClosureFacts {
  readonly state: ClosedOrderState
  /** The broker's stamp of the order's end, verbatim. */
  readonly broker_time: string
  /** That end, placed by the offset of its own date (D-352). */
  readonly closed_at: string
}

/**
 * **A plan in the journal whose order ended without filling** (day 23B-5, spec §3, D-359): the broker's own order state
 * closes it, with that state as evidence. `ticket` is the order's — the closure's id in the apply. Written together, by
 * one tick for the group (`scope-warden`): each is the broker's fact, not a choice per row.
 */
export interface ClosureRow extends ClosureFacts {
  readonly ticket: Ticket
  /** The live plan holding the order's ticket. */
  readonly plan: { readonly card_id: string; readonly occurred_at: string }
  readonly symbol: string
  /** The local day of the order's end — the tab the closure belongs to. */
  readonly day: string
  readonly clock_assumed: boolean
}

/** The columns a stop row may fill: "stop when set" with its source and time, the target, and the two shown-only pairs. */
export type StopFillColumn =
  | 'stop_price_scaled' | 'target_price_scaled' | 'stop_source' | 'stop_set_broker_time'
  | 'startup_stop_scaled' | 'startup_target_scaled' | 'close_stop_scaled' | 'close_target_scaled'

/**
 * **A `#trade` already in the journal, and the stops its blank columns would take** (day 23C-2, D-375). Written for the
 * group by one tick, like the closures: each is what MetaTrader saw, filled only where his card holds nothing. `ticket`
 * is the card's opening deal — the row's id in the apply, and the guard that the card still holds it.
 */
export interface StopRow {
  readonly ticket: Ticket
  /** In the fingerprint: an edit to the card between preview and confirm changes what was shown, so it is a 409. */
  readonly card: { readonly card_id: string; readonly occurred_at: string; readonly updated_at: string }
  readonly symbol: string
  readonly scale: number
  readonly fills: Partial<Record<StopFillColumn, string | number>>
  /** A stop or a target he typed that differs from the broker's — kept, and named so he knows. */
  readonly keeps: readonly { readonly column: 'stop_price_scaled' | 'target_price_scaled'; readonly typed: number }[]
  /** Derived for the preview from the stop it fills, never stored; null when no stop is filled or the time is unknown. */
  readonly seconds_without_stop: number | null
  /** The stop's time came from the log, placed by an offset no measurement vouches for (D-352). */
  readonly clock_assumed: boolean
  /** "When set" was not on the losing side of the entry, so it was not proposed as the stop. */
  readonly dropped: boolean
}

export interface SyncedRow {
  readonly ticket: Ticket
  readonly kind: CardKindId
}

export type RowRefusal =
  | { readonly ticket: Ticket; readonly symbol: string; readonly refusal: TradeRefusal | FillRefusal }
  | { readonly ticket: Ticket; readonly symbol: string; readonly refusal: { reason: 'no-entry' } }
  | ReadRefusal

export type SyncRefusal =
  /** The terminal is not this account's login, or the account names none (D-244). */
  | { readonly reason: 'binding'; readonly binding: Exclude<Binding, 'matching'> }
  /** Without a measured offset, which local day a deal falls on is unknown (D-321). */
  | { readonly reason: 'clock'; readonly clock: ClockRefusal; readonly detail: string }

export type DaySyncProposal =
  | { readonly ok: false; readonly refusal: SyncRefusal }
  | {
      readonly ok: true
      /** Plans first: a trade row may link to one, and the apply writes them in this order. */
      readonly rows: readonly SyncRow[]
      readonly synced: readonly SyncedRow[]
      readonly refused: readonly RowRefusal[]
      /** Plans the broker's order state closes (23B-5) — what used to be a count of ended orders. */
      readonly closures: readonly ClosureRow[]
      /** The `#trade` cards already written whose blank stop columns the stops fill (23C-2, `stop-rows.ts`). */
      readonly stops: readonly StopRow[]
      /** The recorded trades with no plan that a ticket names one for (5L-B-fix, `plan-links.ts`). */
      readonly plan_links: readonly PlanLinkRow[]
      /**
       * **The stored measurement every row was placed by**, because this read could not measure the clock (D-380) —
       * every row is then "clock assumed", and the preview names this date. Null when this read measured it.
       */
      readonly clock_from: Measurement | null
    }

/**
 * **The rows of this same sync a row's links point at** — its plan row, the trade row it settles — by ticket
 * (23B-1d). Both links are write-once, so a row chosen without the rows it depends on would land unlinked for good:
 * the apply refuses that (`choiceRefusal`) and the preview's picks carry them together (`picks.ts`).
 */
export function dependsOn(row: Pick<SyncRow, 'plan' | 'settles'>): Ticket[] {
  return [row.plan, row.settles].flatMap((target) => (target !== null && 'row_ticket' in target ? [target.row_ticket] : []))
}
