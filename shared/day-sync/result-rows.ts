import { cardsOfKind } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Card } from '../schemas/card.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'
import type { RemovedTicket } from '../schemas/deleted-ticket.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { resultFillFor } from '../result-fill.ts'
import { deletedHolding, resultTwinOf, twinFacts } from './look-alikes.ts'
import type { RowRefusal, SettlesTarget, SyncedRow, SyncRow } from './proposal.ts'

/**
 * **The day sync's `#result` rows: one per closing deal on the tab's day** (day 23B-1d, HAMRAH_DAY_SYNC_SPEC §3).
 * Pure; `propose.ts` calls it once the opening deals are rows, so every trade a result could settle is known.
 *
 * Each row's money is that deal's net (`resultFillFor`); a partial close is two deals and so two rows, each settling
 * the one `#trade` of their position (MT5 §7.3). Which trade, by ticket only: the deal in this read that opened the
 * same position, then the live card or the sync row holding that deal's ticket (`settlesOf`).
 */
export interface ResultRowsInput {
  readonly resultKind: CardKindId
  readonly tradeKind: CardKindId
  /** The tab's closing deals, oldest first. */
  readonly closings: readonly Deal[]
  /** Every deal of the read — where a closing deal's opening deal is looked for. */
  readonly deals: readonly Deal[]
  readonly instruments: readonly Instrument[]
  readonly ticketed: readonly Card[]
  /** The live cards of the days in scope; a row's typed look-alikes are the ones filed on its own day. */
  readonly scopeCards: readonly Card[]
  readonly deletedTicketed: readonly RemovedTicket[]
  /** This sync's `#trade` rows, already decided. */
  readonly tradeRows: readonly SyncRow[]
  readonly instantOf: (stamp: number) => string
  readonly dayOf: (stamp: number) => string
  /** Whether the offset a stamp is placed by was assumed rather than measured for its date (23B-4). */
  readonly assumedOf: (stamp: number) => boolean
  /** The day the account opened, or null when the caller did not say: an opening before it is the initial balance's. */
  readonly openedOn: string | null
}

export interface ResultRows {
  readonly rows: SyncRow[]
  readonly synced: SyncedRow[]
  readonly refused: RowRefusal[]
}

export function resultRows(input: ResultRowsInput): ResultRows {
  const { resultKind, tradeKind } = input
  const taken = cardsOfKind(input.ticketed, resultKind).flatMap((card) => card.mt5_ticket ?? [])
  const handResults = cardsOfKind(input.scopeCards, resultKind).filter((card) => card.mt5_ticket === null)
  const deletedResults = cardsOfKind(input.deletedTicketed, resultKind)
  const tradeCards = cardsOfKind(input.ticketed, tradeKind)

  const claimed = new Set<string>()
  const rows: SyncRow[] = []
  const synced: SyncedRow[] = []
  const refused: RowRefusal[] = []

  for (const deal of input.closings) {
    const outcome = resultFillFor(deal, input.instruments, taken)
    if (!outcome.ok) {
      if (outcome.refusal.reason === 'ticket-taken') synced.push({ ticket: deal.ticket, kind: resultKind })
      else refused.push({ ticket: deal.ticket, symbol: deal.symbol, refusal: outcome.refusal })
      continue
    }
    const { fill } = outcome
    const occurredAt = input.instantOf(deal.broker_time_unix)
    const day = input.dayOf(deal.broker_time_unix)
    const settles = settlesOf(deal, input, tradeCards)
    // Oldest deal first claims a typed result; a claimed one is no twin for a later deal (one card, one row).
    const unclaimed = handResults.filter((card) => card.day === day && !claimed.has(card.id))
    const twin = resultTwinOf(fill.profit_minor - fill.loss_minor, occurredAt, unclaimed)
    if (twin !== null) claimed.add(twin.id)
    const deleted = deletedHolding(deletedResults, [fill.mt5_ticket])
    // A result travels with the trade row it settles (23B-1d): if that row starts on skip, so does this one.
    const tradeSkipped = settles !== null && 'row_ticket' in settles &&
      input.tradeRows.some((row) => row.ticket === settles.row_ticket && row.choice === 'skip')
    // Its opening deal was read and no `#trade` holds it: written now, it would stay unlinked for good (D-335), so it
    // starts unticked and he syncs that day first (owner's ruling, 23B-2). On "sync what's missing" the opening's
    // own row is in the same preview, so there it is a `row_ticket`, not `unrecorded`.
    const tradeUnrecorded = 'opening' in settles && settles.opening === 'unrecorded'

    rows.push({
      ticket: fill.mt5_ticket,
      kind: resultKind,
      day,
      symbol: fill.symbol,
      broker_time: fill.broker_time,
      scale: deal.price_scale,
      clock_assumed: input.assumedOf(deal.broker_time_unix),
      columns: {
        profit_minor: fill.profit_minor, loss_minor: fill.loss_minor, mt5_ticket: fill.mt5_ticket,
        commission_minor: fill.commission_minor, swap_minor: fill.swap_minor, mt5_broker_time: fill.broker_time,
        occurred_at: occurredAt,
        // 0024: what the deal was filled at and why it closed — written with the card, and never again by a sync.
        exit_price_scaled: fill.exit_price_scaled, exit_price_scale: fill.exit_price_scale, exit_reason: fill.exit_reason,
        closed_volume_lots_hundredths: fill.closed_volume_lots_hundredths, // 0028: how much of the position it closed
      },
      plan: null,
      settles,
      twin: twin === null ? null : twinFacts(twin),
      // A result's twin only unticks: there is no link to offer (D-310).
      link: null,
      deleted,
      plan_twin: null,
      opening_sum: null, closure: null, add: null,
      choice: twin === null && deleted === null && !tradeSkipped && !tradeUnrecorded ? 'write' : 'skip',
    })
  }
  return { rows, synced, refused }
}

/**
 * **The `#trade` this closing deal settles, by ticket only.** Its opening deal is the deal in this read on the same
 * position whose own entry says it opened it (`sideOfDeal`). A live trade holding that deal's ticket comes first;
 * then this sync's trade row for it. With neither, the row says why it is written alone — the opening deal was not
 * read at all, or was read (on another day, or refused) and no `#trade` holds it.
 */
function settlesOf(deal: Deal, input: ResultRowsInput, tradeCards: readonly Card[]): SettlesTarget {
  const opening = input.deals.find((one) => one.position_id === deal.position_id && sideOfDeal(one.entry) === 'opening')
  if (opening === undefined) return { opening: 'unread' }
  const card = tradeCards.find((one) => one.mt5_ticket === opening.ticket)
  if (card !== undefined) return { card_id: card.id, occurred_at: card.occurred_at }
  if (input.tradeRows.some((row) => row.ticket === opening.ticket)) return { row_ticket: opening.ticket }
  const day = input.dayOf(opening.broker_time_unix)
  // Opened before the account opened in the journal: no `#trade` will ever hold it (`data-integrity-reviewer`, 23B-2).
  if (input.openedOn !== null && day < input.openedOn) return { opening: 'before-opened', day }
  return { opening: 'unrecorded', day }
}
