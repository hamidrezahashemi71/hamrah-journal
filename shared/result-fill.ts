import { brokerStampIso } from './broker-clock.ts'
import type { Deal } from './schemas/deal.ts'
import { exitReasonOf, type ExitReason } from './schemas/exit-facts.ts'
import type { Instrument } from './schemas/instrument.ts'
import type { Ticket } from './schemas/primitives.ts'
import { definitionFor } from './instrument-definition.ts'
import type { TradeRefusal } from './trade-fill.ts'

/**
 * **The rules a `#result` read off its closing deal obeys** (day 23B-1d, HAMRAH_DAY_SYNC_SPEC §3) — the third of
 * the fills, beside `terminal-fill.ts` (`#plan`) and `trade-fill.ts` (`#trade`). Pure: no SQL, no clock (rule 8).
 *
 * **One closing deal is one result.** A partial close is two deals, so it is two results, each counted once
 * (`PHASE2_MT5_FILL_SPEC.md` §7.3) — never one result adding up two amounts made at different prices and times.
 *
 * **Its money is that deal's NET figure** (D-223): profit + commission + swap, as MetaTrader's History row shows it,
 * split into the two non-negative columns by its sign. The deal's own commission and swap are kept beside the net,
 * never added to it again — the registry's `balanceTerms` count a result's net and nothing else of it (R-b, D-312).
 * An entry commission is the `#trade`'s own, and is not here.
 *
 * Which side a deal is on is the caller's question, answered by `sideOfDeal` before this is asked.
 */

/** Why a closing deal cannot become a `#result` — the `#trade` fill's own refusals, so the sentences are the same. */
export type ResultRefusal = Extract<TradeRefusal, { reason: 'unknown-symbol' | 'scale-mismatch' | 'fee-charged' | 'ticket-taken' }>

export interface ResultFill {
  /** The journal's spelling of the deal's symbol — shown on the preview row; a `#result` has no symbol column. */
  readonly symbol: string
  readonly profit_minor: number
  readonly loss_minor: number
  readonly mt5_ticket: Ticket
  /** The closing deal's own costs, signed, read and never computed — already inside the net above. */
  readonly commission_minor: number
  readonly swap_minor: number
  /** The broker's wall clock, verbatim, with no offset on it (D-276). */
  readonly broker_time: string
  /** The position this deal closed — a number, never a ticket (D-233): what finds the `#trade` it settles. */
  readonly position_id: number
  /**
   * **The price the deal was filled at, with the scale it is in, and why it closed** (0024, D-458/D-459) — read and
   * never computed, and never part of the net above. The scale is the deal's own, kept beside the price because a
   * `#result` has no symbol to find one by. A null reason is one the connector did not send.
   */
  readonly exit_price_scaled: number
  readonly exit_price_scale: number
  readonly exit_reason: ExitReason | null
  /** **How much of the position this deal closed** (0028, D-498) — the deal's own volume, 1 = 0.01 lot. */
  readonly closed_volume_lots_hundredths: number
}

export type ResultFillOutcome = { ok: true; fill: ResultFill } | { ok: false; refusal: ResultRefusal }

/**
 * @param taken the tickets a live `#result` in this account already holds — read from the store.
 */
export function resultFillFor(deal: Deal, instruments: readonly Instrument[], taken: readonly Ticket[]): ResultFillOutcome {
  /**
   * **An unknown symbol is refused by name** (spec §2), as for a `#trade`: its trade cannot exist either (the
   * symbol column references `instruments`), and a result the journal could not pair with anything is a figure
   * nobody could check. No pricing is involved — a net is already in the account's currency — so this is the
   * spec's rule, not a guard against a multiplier.
   */
  const instrument = definitionFor(instruments, deal.symbol)
  if (instrument === null) return { ok: false, refusal: { reason: 'unknown-symbol', symbol: deal.symbol } }

  /**
   * **The closing deal is refused at another scale, as its opening deal is** (INSTR-1, D-481 …). Until 0027 this was
   * not checked: the trade was refused for its scale and the result was not, so an exit price in one scale could be
   * written beside a trade the account prices in another. Now that two brokers may quote one symbol differently, the
   * exit is held to the account's own definition like every other price of the position.
   */
  if (deal.price_scale !== instrument.price_scale) {
    return { ok: false, refusal: { reason: 'scale-mismatch', symbol: deal.symbol, terminalScale: deal.price_scale, journalScale: instrument.price_scale } }
  }

  /** No fee column, and a net that left one out would be money arriving from nowhere — refused, never dropped. */
  if (deal.fee_minor !== 0) return { ok: false, refusal: { reason: 'fee-charged', fee_minor: deal.fee_minor } }

  if (taken.includes(deal.ticket)) return { ok: false, refusal: { reason: 'ticket-taken', ticket: deal.ticket } }

  const net = deal.profit_minor + deal.commission_minor + deal.swap_minor
  return {
    ok: true,
    fill: {
      symbol: instrument.symbol,
      // The sign lives in which column it is (SPEC.md §4): both magnitudes, one of them zero.
      profit_minor: net > 0 ? net : 0,
      loss_minor: net < 0 ? -net : 0,
      mt5_ticket: deal.ticket,
      commission_minor: deal.commission_minor,
      swap_minor: deal.swap_minor,
      broker_time: brokerStampIso(deal.broker_time_unix),
      position_id: deal.position_id,
      exit_price_scaled: deal.price_scaled,
      exit_price_scale: deal.price_scale,
      exit_reason: exitReasonOf(deal.reason),
      closed_volume_lots_hundredths: deal.volume_lots_hundredths,
    },
  }
}
