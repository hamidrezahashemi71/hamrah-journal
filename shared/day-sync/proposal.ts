import type { ClockRefusal } from '../broker-clock.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Card } from '../schemas/card.ts'
import type { DayOrderRefusal } from '../schemas/day-order.ts'
import type { Ticket } from '../schemas/primitives.ts'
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
  | 'plan_source' | 'mt5_ticket' | 'commission_minor' | 'swap_minor' | 'mt5_broker_time'
>> & { readonly occurred_at: string }

/** A card in the journal that looks like this deal and holds no ticket — never linked here (D-311, 23B-1). */
export interface HandWrittenTwin {
  readonly card_id: string
  readonly occurred_at: string
  /** In the fingerprint: an edit to the twin between preview and apply changes what was shown. */
  readonly updated_at: string
}

export interface SyncRow {
  /** The broker ticket the row writes — `ORDER:<n>` or `DEAL:<n>` — and the row's id in the apply. */
  readonly ticket: Ticket
  readonly kind: CardKindId
  readonly columns: RowColumns
  /** The broker's own stamp, verbatim, for the preview — on a `#plan`, the order's setup time (D-313). */
  readonly broker_time: string
  /** Prices are integers at this scale; carried so the preview formats them with the scale checked. */
  readonly scale: number
  /**
   * The plan this row is recorded from: a live card already holding the ticket, or a plan row of this
   * same sync (written first, in the same transaction). Null when there is none.
   */
  readonly plan: { readonly card_id: string } | { readonly row_ticket: Ticket } | null
  readonly twin: HandWrittenTwin | null
  /** Ticked unless a hand-written twin may already be this deal (D-311: never a second card unasked). */
  readonly ticked: boolean
}

export interface SyncedRow {
  readonly ticket: Ticket
  readonly kind: CardKindId
}

export type RowRefusal =
  | { readonly ticket: Ticket; readonly symbol: string; readonly refusal: TradeRefusal | FillRefusal }
  | { readonly ticket: Ticket; readonly symbol: string; readonly refusal: { reason: 'no-entry' } }
  | { readonly ticket: Ticket; readonly symbol: string; readonly refusal: { reason: DayOrderRefusal['reason']; detail: string } }

/** Facts read and not synced by this session — counted, with no control (D-310, scope-warden). */
export interface NotYetSynced {
  /** Cancelled, expired or rejected orders set up today: 23B-2's closures. */
  readonly ended_orders: number
  /** OUT, OUT_BY and INOUT deals today: 23B-1's results. */
  readonly closing_deals: number
}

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
      readonly not_yet: NotYetSynced
    }
