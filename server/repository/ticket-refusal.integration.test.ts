import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import { cardHoldingTicket, CardTicketTaken } from './card-refusals.ts'
import { createCard, getCard } from './cards.ts'
import { deleteCard, restoreCard } from './deleted-cards.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **The index's refusals, said as sentences** (day 18, `PHASE2_MT5_FILL_SPEC.md` §7 and §7.1).
 *
 * `idx_cards_ticket` is the guarantee, and `migrate-ticket.integration.test.ts` proves it holds with
 * these checks absent. This file is about the *other* half of §7: *"the UI must say so plainly when the
 * index refuses"* — with a link to the card, not a constraint error. Both exist on purpose. A rule that
 * lives only in a function is a property of whoever calls it (D-087), and `restoreNewestBackup` calls
 * `createCard` directly.
 */

const AT = '2026-09-18T10:00:00+03:30'
const TICKET = 'ORDER:375371967'

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount()).id
})

afterEach(() => {
  temp.cleanup()
})

const planWithTicket = (ticket: string | null = TICKET) =>
  makeCard(accountId, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: ticket })

describe('filling the same order twice', () => {
  /**
   * The sentence names the ticket **and** the kind, because that is what tells him where to look. A bare
   * "already filled" would leave him hunting through the day for a card he may have written hours ago.
   */
  it('refuses the second fill, naming the ticket and the kind', () => {
    createCard(temp.db, planWithTicket())

    expect(() => createCard(temp.db, planWithTicket())).toThrow(CardTicketTaken)
    expect(() => createCard(temp.db, planWithTicket())).toThrow(/ORDER:375371967 is already on a #plan/)
  })

  /**
   * **D-235's plan/trade pair is allowed by the index and refused here — today, and correctly.**
   *
   * The index keys on `(account_id, kind, mt5_ticket)` precisely so a `#plan` and the `#trade` recorded
   * from it may both hold one `POSITION:` ticket: three kinds about one position are three records of
   * one thing, not three counts of it. `migrate-ticket.integration.test.ts` proves the table allows it.
   *
   * The repository refuses it anyway, one layer up, because `#trade` does not **declare** `mt5_ticket`
   * until the deal fill — so `CardSchema` forces the column null on it, reading the rule off the
   * registry (`filledFromTerminal`). Zod stricter than the DDL is the safe direction (D-015), and the
   * day `#trade` declares the column this test's subject changes with it.
   */
  it('refuses a ticket on a kind that does not declare one — for now', () => {
    createCard(temp.db, planWithTicket())
    expect(() => createCard(temp.db, makeCard(accountId, { kind: 'TRADE', mt5_ticket: TICKET }))).toThrow(
      /mt5_ticket/,
    )
  })

  it('allows a second account to hold it', () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Live' })).id
    createCard(temp.db, planWithTicket())
    expect(() =>
      createCard(temp.db, makeCard(other, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET })),
    ).not.toThrow()
  })

  /** Hand-written cards are exempt, or the second plan he ever typed would be refused. */
  it('never refuses a card with no ticket', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(() => createCard(temp.db, planWithTicket(null))).not.toThrow()
    }
  })
})

describe('restoring a card whose ticket was taken while it was deleted', () => {
  /**
   * **D-229's consequence.** A deleted card's ticket is free, so he may fill the same order again — and
   * then the deleted card cannot come back, because one execution would be on two live cards of one kind.
   */
  it('refuses the restore, naming the ticket and the kind', () => {
    const first = createCard(temp.db, planWithTicket())
    deleteCard(temp.db, first.id, AT)
    createCard(temp.db, planWithTicket())

    expect(() => restoreCard(temp.db, first.id)).toThrow(CardTicketTaken)
    expect(() => restoreCard(temp.db, first.id)).toThrow(/ORDER:375371967 is now on another #plan/)
    // And it is still deleted — a refused restore must not half-happen.
    expect(getCard(temp.db, first.id)).toBeNull()
  })

  /** The ordinary case, which the check must not break: nothing took it, so it comes back. */
  it('restores when the ticket is still free', () => {
    const card = createCard(temp.db, planWithTicket())
    deleteCard(temp.db, card.id, AT)

    expect(restoreCard(temp.db, card.id)?.id).toBe(card.id)
    expect(getCard(temp.db, card.id)?.mt5_ticket).toBe(TICKET)
  })

  /** A card that was never filled from the terminal restores as it always did. */
  it('restores a hand-written card with no ticket', () => {
    const card = createCard(temp.db, planWithTicket(null))
    deleteCard(temp.db, card.id, AT)

    expect(restoreCard(temp.db, card.id)?.id).toBe(card.id)
  })

  /** Deleting and restoring the *same* card is not a collision with itself. */
  it('does not refuse a card whose only holder is itself', () => {
    const card = createCard(temp.db, planWithTicket())
    deleteCard(temp.db, card.id, AT)
    expect(() => restoreCard(temp.db, card.id)).not.toThrow()
  })
})

describe('who holds a ticket', () => {
  /** Live only: a refusal pointing at a card he cannot see is worse than no refusal at all (D-229). */
  it('does not count a deleted card as holding one', () => {
    const card = createCard(temp.db, planWithTicket())
    expect(cardHoldingTicket(temp.db, accountId, 'PLAN', TICKET)?.id).toBe(card.id)

    deleteCard(temp.db, card.id, AT)
    expect(cardHoldingTicket(temp.db, accountId, 'PLAN', TICKET)).toBeNull()
  })
})
