import { cardsOfKind } from '../card-kinds/link.ts'
import type { CardKindId } from '../card-kinds/types.ts'
import type { Card } from '../schemas/card.ts'
import { sideOfDeal, type Deal } from '../schemas/deal.ts'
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
  readonly dayCards: readonly Card[]
  readonly deletedTicketed: readonly Card[]
  /** This sync's `#trade` rows, already decided. */
  readonly tradeRows: readonly SyncRow[]
  readonly instantOf: (stamp: number) => string
  readonly dayOf: (stamp: number) => string
}

export interface ResultRows {
  readonly rows: SyncRow[]
  readonly synced: SyncedRow[]
  readonly refused: RowRefusal[]
}

export function resultRows(input: ResultRowsInput): ResultRows {
  const { resultKind, tradeKind } = input
  const taken = cardsOfKind(input.ticketed, resultKind).flatMap((card) => card.mt5_ticket ?? [])
  const handResults = cardsOfKind(input.dayCards, resultKind).filter((card) => card.mt5_ticket === null)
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
    const settles = settlesOf(deal, input, tradeCards)
    // Oldest deal first claims a typed result; a claimed one is no twin for a later deal (one card, one row).
    const twin = resultTwinOf(fill.profit_minor - fill.loss_minor, occurredAt, handResults.filter((card) => !claimed.has(card.id)))
    if (twin !== null) claimed.add(twin.id)
    const deleted = deletedHolding(deletedResults, [fill.mt5_ticket])
    // A result travels with the trade row it settles (23B-1d): if that row starts on skip, so does this one.
    const tradeSkipped = settles !== null && 'row_ticket' in settles &&
      input.tradeRows.some((row) => row.ticket === settles.row_ticket && row.choice === 'skip')

    rows.push({
      ticket: fill.mt5_ticket,
      kind: resultKind,
      symbol: fill.symbol,
      broker_time: fill.broker_time,
      scale: deal.price_scale,
      columns: {
        profit_minor: fill.profit_minor, loss_minor: fill.loss_minor, mt5_ticket: fill.mt5_ticket,
        commission_minor: fill.commission_minor, swap_minor: fill.swap_minor, mt5_broker_time: fill.broker_time,
        occurred_at: occurredAt,
      },
      plan: null,
      settles,
      twin: twin === null ? null : twinFacts(twin),
      // A result's twin only unticks: there is no link to offer (D-310).
      link: null,
      deleted,
      plan_twin: null,
      choice: twin === null && deleted === null && !tradeSkipped ? 'write' : 'skip',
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
  return { opening: 'unrecorded', day: input.dayOf(opening.broker_time_unix) }
}
