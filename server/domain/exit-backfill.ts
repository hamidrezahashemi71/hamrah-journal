import { cardsOfKind } from '../../shared/card-kinds/link.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { sideOfDeal, type Deal } from '../../shared/schemas/deal.ts'
import { exitReasonOf, type ExitReason } from '../../shared/schemas/exit-facts.ts'

/**
 * **What the one-time backfill would write, decided before anything is written** (EXIT-PRICE part 1, D-463; D-383's
 * "blank-only backfill of every existing result from MT5 history"). Pure: no SQL, no clock, no connector — the
 * dry run prints exactly this, and the real run writes exactly this.
 *
 * **A card is filled only from the deal its own ticket names.** Never by price, time or amount: the ticket is the one
 * thing that says which execution a card is about (D-235), and a result that carries none is listed and left alone.
 *
 * **Blank-only, per fact.** The price (with its scale) and the reason are filled separately, each only where the card
 * holds none — so a result an older connector wrote with a price and no reason gets its reason, and nothing it holds
 * is replaced. The repository says `IS NULL` again in the SQL (`card-exit.ts`); this is the first of the two guards.
 *
 * Soft-deleted results are included: a card he deleted can be restored whole (D-218), and a restored result with a
 * hole where every other one has a price would be a stale row nobody could explain. They are marked in the listing.
 */

/** Why a card that carries a `DEAL:` ticket cannot be filled this run. */
export type CannotFill =
  /** Its account is bound to another login than the one MetaTrader is logged into — run again logged into that one. */
  | { readonly reason: 'other-login'; readonly login: number | null }
  /** MetaTrader's history for this login, read from the day the account opened, holds no deal with this ticket. */
  | { readonly reason: 'not-in-history' }
  /** The ticket names a deal that opened a position. It is not an exit, so it has no exit price. */
  | { readonly reason: 'not-a-closing-deal'; readonly entry: Deal['entry'] }
  /** The price is already there and only the reason is blank — and this connector does not send reasons. */
  | { readonly reason: 'reason-not-sent' }

export interface ExitFill {
  readonly card: Card
  /** Present only when the card's price is blank. The two are written together or not at all. */
  readonly price: { readonly exit_price_scaled: number; readonly exit_price_scale: number } | null
  /** Present only when the card's reason is blank and the connector sent one. */
  readonly reason: ExitReason | null
}

export interface ExitBackfillPlan {
  readonly fill: readonly ExitFill[]
  readonly cannot: readonly { readonly card: Card; readonly why: CannotFill }[]
  /** Results with no ticket — typed by hand. Listed, never touched. */
  readonly noTicket: readonly Card[]
  /** Results that already hold both facts. Counted, so the listing adds up to every result in the journal. */
  readonly complete: number
}

export interface ExitBackfillInput {
  /** Every card in the journal, deleted ones too. */
  readonly cards: readonly Card[]
  readonly accounts: readonly Account[]
  /** The kind a closing deal fills, as the registry names it (`kindFilledFrom('DEAL', 'closing')`). */
  readonly resultKind: CardKindId
  /** The login MetaTrader is logged into, and every deal of its history since that account opened. */
  readonly login: number
  readonly deals: readonly Deal[]
}

export function planExitBackfill({ cards, accounts, resultKind, login, deals }: ExitBackfillInput): ExitBackfillPlan {
  const fill: ExitFill[] = []
  const cannot: { card: Card; why: CannotFill }[] = []
  const noTicket: Card[] = []
  let complete = 0

  for (const card of cardsOfKind(cards, resultKind)) {
    if (card.mt5_ticket === null) {
      noTicket.push(card)
      continue
    }
    const priceBlank = card.exit_price_scaled === null
    const reasonBlank = card.exit_reason === null
    if (!priceBlank && !reasonBlank) {
      complete += 1
      continue
    }

    const bound = accounts.find((account) => account.id === card.account_id)?.mt5_account_number ?? null
    if (bound !== login) {
      cannot.push({ card, why: { reason: 'other-login', login: bound } })
      continue
    }
    const deal = deals.find((one) => one.ticket === card.mt5_ticket)
    if (deal === undefined) {
      cannot.push({ card, why: { reason: 'not-in-history' } })
      continue
    }
    if (sideOfDeal(deal.entry) !== 'closing') {
      cannot.push({ card, why: { reason: 'not-a-closing-deal', entry: deal.entry } })
      continue
    }

    const price = priceBlank ? { exit_price_scaled: deal.price_scaled, exit_price_scale: deal.price_scale } : null
    const reason = reasonBlank ? exitReasonOf(deal.reason) : null
    if (price === null && reason === null) cannot.push({ card, why: { reason: 'reason-not-sent' } })
    else fill.push({ card, price, reason })
  }

  return { fill, cannot, noTicket, complete }
}
