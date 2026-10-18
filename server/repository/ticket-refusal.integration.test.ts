import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import { cardHoldingTicket, CardTicketTaken } from './card-refusals.ts'
import { createCard, getCard, listAllCards, updateCard } from './cards.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreNewestBackup } from '../backup/restore.ts'
import { deleteCard, restoreCard } from './deleted-cards.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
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
    createCard(temp.db, planWithTicket(), { by: 'owner' })

    expect(() => createCard(temp.db, planWithTicket(), { by: 'owner' })).toThrow(CardTicketTaken)
    expect(() => createCard(temp.db, planWithTicket(), { by: 'owner' })).toThrow(/ORDER:375371967 is already on a #plan/)
  })

  /**
   * **D-235's plan/trade pair, finally reachable — day 21.**
   *
   * The index keys on `(account_id, kind, mt5_ticket)` precisely so a `#plan` and the `#trade` recorded
   * from it may both hold one ticket: three kinds about one position are three records of one thing, not
   * three counts of it. `migrate-ticket.integration.test.ts` proved the table allowed it from the start.
   *
   * Until day 21 the repository refused it anyway, one layer up, because `#trade` did not **declare**
   * `mt5_ticket` — so `CardSchema` forced the column null on it, reading the rule off the registry. That
   * is what this test asserted, and its own note said the subject would change the day the deal fill
   * declared the column. It has: `tradeKind.filledFromTerminal` is `['DEAL']`, and the pair is allowed.
   */
  it('lets a #plan and a #trade hold one ticket, which is what the index is keyed for', () => {
    createCard(temp.db, planWithTicket(), { by: 'owner' })
    expect(() =>
      createCard(temp.db, makeTradeCard(accountId, { mt5_ticket: TICKET }), { by: 'owner' }),
    ).not.toThrow()
  })

  /** And the thing the index exists for: one execution cannot become two cards of one kind. */
  it('refuses a second #trade on one deal, naming the ticket and the kind', () => {
    const deal = { mt5_ticket: 'DEAL:341997839' } as const
    createCard(temp.db, makeTradeCard(accountId, deal), { by: 'owner' })

    expect(() => createCard(temp.db, makeTradeCard(accountId, deal), { by: 'owner' })).toThrow(CardTicketTaken)
    expect(() => createCard(temp.db, makeTradeCard(accountId, deal), { by: 'owner' })).toThrow(
      /DEAL:341997839 is already on a #trade/,
    )
  })

  it('allows a second account to hold it', () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Live' })).id
    createCard(temp.db, planWithTicket(), { by: 'owner' })
    expect(() =>
      createCard(temp.db, makeCard(other, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET }), { by: 'owner' }),
    ).not.toThrow()
  })

  /** Hand-written cards are exempt, or the second plan he ever typed would be refused. */
  it('never refuses a card with no ticket', () => {
    for (let i = 0; i < 3; i += 1) {
      expect(() => createCard(temp.db, planWithTicket(null), { by: 'owner' })).not.toThrow()
    }
  })
})

describe('restoring a card whose ticket was taken while it was deleted', () => {
  /**
   * **D-229's consequence.** A deleted card's ticket is free, so he may fill the same order again — and
   * then the deleted card cannot come back, because one execution would be on two live cards of one kind.
   */
  it('refuses the restore, naming the ticket and the kind', () => {
    const first = createCard(temp.db, planWithTicket(), { by: 'owner' })
    deleteCard(temp.db, first.id, AT)
    createCard(temp.db, planWithTicket(), { by: 'owner' })

    expect(() => restoreCard(temp.db, first.id)).toThrow(CardTicketTaken)
    expect(() => restoreCard(temp.db, first.id)).toThrow(/ORDER:375371967 is now on another #plan/)
    // And it is still deleted — a refused restore must not half-happen.
    expect(getCard(temp.db, first.id)).toBeNull()
  })

  /** The ordinary case, which the check must not break: nothing took it, so it comes back. */
  it('restores when the ticket is still free', () => {
    const card = createCard(temp.db, planWithTicket(), { by: 'owner' })
    deleteCard(temp.db, card.id, AT)

    expect(restoreCard(temp.db, card.id)?.id).toBe(card.id)
    expect(getCard(temp.db, card.id)?.mt5_ticket).toBe(TICKET)
  })

  /** A card that was never filled from the terminal restores as it always did. */
  it('restores a hand-written card with no ticket', () => {
    const card = createCard(temp.db, planWithTicket(null), { by: 'owner' })
    deleteCard(temp.db, card.id, AT)

    expect(restoreCard(temp.db, card.id)?.id).toBe(card.id)
  })

  /** Deleting and restoring the *same* card is not a collision with itself. */
  it('does not refuse a card whose only holder is itself', () => {
    const card = createCard(temp.db, planWithTicket(), { by: 'owner' })
    deleteCard(temp.db, card.id, AT)
    expect(() => restoreCard(temp.db, card.id)).not.toThrow()
  })
})

/**
 * **Provenance is written once or it is not evidence** (`data-integrity-reviewer`, day 18).
 *
 * `plan.ts` gives `plan_source` one job: a later review must be able to tell an intention he typed from
 * one the terminal supplied. A patch that could stamp it on, or strip it off, would make the column say
 * whatever the last write said — and the reviewer proved both directions were possible.
 *
 * Read back through `getCard`, never off `updateCard`'s return value: that returns the row it validated,
 * not the row the table holds (the day-18 banner, and the accounts bug that taught it).
 */
describe('where a plan came from cannot be patched', () => {
  const filled = () =>
    makeCard(accountId, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET, plan_source: 'OPEN_POSITION' })

  it('cannot be stamped onto a hand-written plan', () => {
    const typed = createCard(temp.db, planWithTicket(null), { by: 'owner' })
    updateCard(temp.db, typed.id, { plan_source: 'OPEN_POSITION' } as never, AT, { by: 'owner' })

    expect(getCard(temp.db, typed.id)?.plan_source).toBeNull()
  })

  it('cannot be stripped from a filled one, which would leave a ticket with no source', () => {
    const card = createCard(temp.db, filled(), { by: 'owner' })
    updateCard(temp.db, card.id, { plan_source: null } as never, AT, { by: 'owner' })

    const stored = getCard(temp.db, card.id)
    expect(stored?.plan_source).toBe('OPEN_POSITION')
    expect(stored?.mt5_ticket).toBe(TICKET)
  })

  /** The edits he really makes still land — the rule is about provenance, not about the card. */
  it('leaves the rest of the card patchable', () => {
    const card = createCard(temp.db, filled(), { by: 'owner' })
    updateCard(temp.db, card.id, { body: 'why I took it' }, AT, { by: 'owner' })

    const stored = getCard(temp.db, card.id)
    expect(stored?.body).toBe('why I took it')
    expect(stored?.plan_source).toBe('OPEN_POSITION')
  })
})

describe('who holds a ticket', () => {
  /** Live only: a refusal pointing at a card he cannot see is worse than no refusal at all (D-229). */
  it('does not count a deleted card as holding one', () => {
    const card = createCard(temp.db, planWithTicket(), { by: 'owner' })
    expect(cardHoldingTicket(temp.db, accountId, 'PLAN', TICKET)?.id).toBe(card.id)

    deleteCard(temp.db, card.id, AT)
    expect(cardHoldingTicket(temp.db, accountId, 'PLAN', TICKET)).toBeNull()
  })
})

/**
 * **The restore path, which is where a check like this goes wrong** (D-229, MT5 §7.1).
 *
 * A backup holds **every** card, deleted ones included (`listAllCards`), and `restoreStoredBackup`
 * re-inserts them all through `createCard` in one transaction. So a perfectly legal journal — a plan he
 * deleted, and a second plan filled from the same order afterwards — comes back through this path as
 * two `createCard` calls carrying one ticket.
 *
 * The index permits it, because it only constrains **live** rows. The check must permit exactly what the
 * index permits, or a legitimate backup becomes one that cannot be restored — and a backup that refuses
 * itself is the worst failure a backup has (D-074).
 */
describe('a deleted card and a live card on one ticket', () => {
  it('lets a deleted card be written when a live card already holds its ticket', () => {
    createCard(temp.db, planWithTicket(), { by: 'owner' })
    const deleted = makeCard(accountId, {
      kind: 'PLAN',
      symbol: 'XAUUSD',
      mt5_ticket: TICKET,
      deleted_at: AT,
    })

    expect(() => createCard(temp.db, deleted, { by: 'owner' })).not.toThrow()
  })

  it('still refuses a second LIVE card, in either insertion order', () => {
    createCard(temp.db, makeCard(accountId, { kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET, deleted_at: AT }), { by: 'owner' })
    expect(() => createCard(temp.db, planWithTicket(), { by: 'owner' })).not.toThrow()
    expect(() => createCard(temp.db, planWithTicket(), { by: 'owner' })).toThrow(CardTicketTaken)
  })
})

/**
 * **The whole round trip, because the two halves above can each be right and the pair still wrong.**
 *
 * This is the case `PHASE2_MT5_FILL_SPEC.md` §7.1 names: *"a backup with two live cards on one ticket
 * fails the insert, the transaction rolls back, and the journal is left as it was"* — and its mirror,
 * which the spec does not name and which matters more, because it is the one that happens to **real
 * data**: a deleted card and a live card on one ticket is a legal journal and must survive a backup.
 */
describe('a backup that holds a ticket', () => {
  const AT_BACKUP = new Date('2026-09-18T08:00:00Z')
  const AT_RESTORE = new Date('2026-09-18T09:00:00Z')

  /**
   * **The insertion order is pinned, and that is the whole test.**
   *
   * `restoreStoredBackup` re-inserts in `listAllCards` order, which is `account_id, day, sort_index, id`
   * — so with one account, one day and one sort index, **the id decides**. The first cut let that fall
   * out of the fixture's incrementing sequence: the deleted card was made first, sorted first, and was
   * therefore inserted while no live card held the ticket. The case passed **with the defect present**.
   *
   * The ids are written by hand so the hazardous order is the one under test: live in first, deleted
   * second, straight into the check.
   */
  it('restores a journal where a filled plan was deleted and the order filled again', () => {
    const deleted = createCard(temp.db, makeCard(accountId, {
      id: 'bbbbbbbb-0000-4000-8000-000000000002',
      kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET,
    }), { by: 'owner' })
    deleteCard(temp.db, deleted.id, AT)
    const live = createCard(temp.db, makeCard(accountId, {
      id: 'aaaaaaaa-0000-4000-8000-000000000001',
      kind: 'PLAN', symbol: 'XAUUSD', mt5_ticket: TICKET,
    }), { by: 'owner' })

    const before = listAllCards(temp.db)
    expect(before.map((card) => card.id), 'the live card restores first — the order that hits the check')
      .toEqual([live.id, deleted.id])
    takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, AT_BACKUP)
    restoreNewestBackup(temp.db, temp.backupsRoot, temp.mediaRoot, AT_RESTORE)

    // Byte for byte, both cards, each in the state it was in.
    expect(listAllCards(temp.db)).toEqual(before)
    expect(getCard(temp.db, live.id)?.mt5_ticket).toBe(TICKET)
    expect(getCard(temp.db, deleted.id)).toBeNull()
  })
})
