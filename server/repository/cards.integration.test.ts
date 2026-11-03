import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import {
  countCardsByDayInMonth,
  createCard,
  getCard,
  getMaxSortIndex,
  listCardsByDay,
  listCardsByMonth,
  listBalanceAffectingCards,
  updateCard,
} from './cards.ts'
import { compareCards } from '../domain/ordering.ts'
import { CARD_KIND_LIST } from '../../shared/card-kinds/index.ts'
import {
  makeAccount,
  makeCard,
  makeResultCard,
  makeTradeCard,
} from '../test-support/fixtures.ts'
import { insertCardOfKind } from '../test-support/card-of-kind.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  const account = makeAccount()
  createAccount(temp.db, account)
  accountId = account.id
})

afterEach(() => {
  temp.cleanup()
})

describe('createCard / getCard', () => {
  it('round-trips every column unchanged', () => {
    const card = makeCard(accountId)
    createCard(temp.db, card, { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
  })

  it('round-trips a RESULT card with both money columns', () => {
    const card = makeResultCard(accountId, { profit_minor: 12_500, loss_minor: 0 })
    createCard(temp.db, card, { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
  })

  it('refuses a card whose account does not exist — the foreign key is live', () => {
    expect(() => createCard(temp.db, makeCard(makeAccount().id), { by: 'owner' })).toThrow(/FOREIGN KEY/)
  })

  /**
   * **The filled plan, through the repository** (day 18, migration 0008) — and it is here because
   * `round-trips every column unchanged` above **cannot** prove it.
   *
   * That test uses `makeCard()`, whose `mt5_ticket` and `plan_source` are null, and a column the
   * repository never writes still reads back null because `CardRowSchema` defaults it (D-086). So it
   * passes whether or not the column is in `COLUMN_NAMES`. That is exactly how `mt5_account_number`
   * reached the DDL and the schema and missed the accounts repository, with every test green, until
   * the day-18 audit found it by hand.
   *
   *   A round-trip test proves nothing about a column whose empty value is also its default.
   *   Give it a value only the round trip could produce.
   *
   * These two columns are what the MetaTrader fill writes. Without this, the fill could record a card
   * carrying neither, and the double-fill index — which keys on `mt5_ticket` — would never see a
   * ticket to refuse.
   */
  it('round-trips a plan filled from a terminal, with its ticket and its source', () => {
    const filled = makeCard(accountId, {
      kind: 'PLAN',
      symbol: 'XAUUSD',
      direction: 'SHORT',
      entry_price_scaled: 437_648,
      stop_price_scaled: 438_213,
      target_price_scaled: 436_624,
      volume_lots_hundredths: 10,
      mt5_ticket: 'POSITION:379336023',
      plan_source: 'OPEN_POSITION',
    })
    createCard(temp.db, filled, { by: 'owner' })

    expect(getCard(temp.db, filled.id)).toEqual(filled)
    // Named individually as well: `toEqual` on the whole row would still pass if BOTH columns were
    // dropped from the repository and from the fixture's expectations at once.
    expect(getCard(temp.db, filled.id)?.mt5_ticket).toBe('POSITION:379336023')
    expect(getCard(temp.db, filled.id)?.plan_source).toBe('OPEN_POSITION')
  })

  /** A hand-written plan carries neither, and that is what null means here — not "not yet read". */
  it('leaves a hand-written plan with no ticket and no source', () => {
    const typed = makeCard(accountId, { kind: 'PLAN', symbol: 'XAUUSD' })
    createCard(temp.db, typed, { by: 'owner' })

    expect(getCard(temp.db, typed.id)?.mt5_ticket).toBeNull()
    expect(getCard(temp.db, typed.id)?.plan_source).toBeNull()
  })

  /**
   * Every position column, through the repository, unchanged. This is what D-019 buys in place of
   * an ORM's compile-time column safety: a column dropped from `COLUMNS`, or misspelled between
   * the INSERT and the SELECT, turns this red rather than silently returning `undefined` for a
   * price the whole position size is computed from.
   */
  it('round-trips a TRADE carrying a full position', () => {
    const card = makeTradeCard(accountId)
    createCard(temp.db, card, { by: 'owner' })
    expect(getCard(temp.db, card.id)).toEqual(card)
  })

  /**
   * **The rows already in his journal.** Migration 0002 copies every existing card across with
   * NULL in each new column, so this is the exact shape of the two trades he back-filled by hand.
   *
   * It has to read back, and reading is where it would break: `CardSchema` parses every row on the
   * way out (D-019), so a position column that was required rather than nullable would throw here
   * — which is a 500 on the day view, for data that is perfectly fine.
   */
  it('round-trips a TRADE with no position on it, which is what a pre-0002 trade is', () => {
    const card = makeCard(accountId, { kind: 'TRADE', timeframe: 'H1', body: 'Long off the low.' })
    createCard(temp.db, card, { by: 'owner' })

    const read = getCard(temp.db, card.id)
    expect(read).toEqual(card)
    expect(read?.entry_price_scaled).toBeNull()
    expect(read?.balance_at_plan_minor).toBeNull()
  })

  it('refuses a TRADE whose stop is on the winning side, before SQLite sees it', () => {
    const card = makeTradeCard(accountId, { stop_price_scaled: 439_500 })
    expect(() => createCard(temp.db, card, { by: 'owner' })).toThrow(/below the entry/)
  })
})

describe('listCardsByDay', () => {
  it('orders by occurred_at, then sort_index, then id — the tiebreakers matter', () => {
    // Two cards share an instant. Without sort_index as a tiebreaker they would swap places
    // between queries and the running balance column would reorder itself between renders.
    const later = makeCard(accountId, { occurred_at: '2026-09-09T21:00:00+03:30', body: 'later' })
    const tiedB = makeCard(accountId, {
      occurred_at: '2026-09-09T09:00:00+03:30',
      sort_index: 1,
      body: 'tied-second',
    })
    const tiedA = makeCard(accountId, {
      occurred_at: '2026-09-09T09:00:00+03:30',
      sort_index: 0,
      body: 'tied-first',
    })

    createCard(temp.db, later, { by: 'owner' })
    createCard(temp.db, tiedB, { by: 'owner' })
    createCard(temp.db, tiedA, { by: 'owner' })

    expect(listCardsByDay(temp.db, accountId, '2026-09-09').map((card) => card.body)).toEqual([
      'tied-first',
      'tied-second',
      'later',
    ])
  })

  it('returns only that day, and only that account', () => {
    const otherAccount = makeAccount()
    createAccount(temp.db, otherAccount)

    createCard(temp.db, makeCard(accountId, { day: '2026-09-09', body: 'mine' }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-09-10', body: 'next day' }), { by: 'owner' })
    createCard(temp.db, makeCard(otherAccount.id, { day: '2026-09-09', body: 'theirs' }), { by: 'owner' })

    expect(listCardsByDay(temp.db, accountId, '2026-09-09').map((card) => card.body)).toEqual(['mine'])
  })
})

describe('listCardsByMonth / countCardsByDayInMonth', () => {
  beforeEach(() => {
    createCard(temp.db, makeCard(accountId, { day: '2026-09-01' }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-09-09' }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-09-09', sort_index: 1 }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-10-01' }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2025-09-09' }), { by: 'owner' })
  })

  it('takes exactly the month asked for — not a neighbouring month or year', () => {
    const days = listCardsByMonth(temp.db, accountId, '2026-09').map((card) => card.day)
    expect(days).toEqual(['2026-09-01', '2026-09-09', '2026-09-09'])
  })

  it('counts cards per day for the day tabs', () => {
    expect(countCardsByDayInMonth(temp.db, accountId, '2026-09')).toEqual([
      { day: '2026-09-01', count: 1 },
      { day: '2026-09-09', count: 2 },
    ])
  })

  it('reports nothing for a month with no cards', () => {
    expect(countCardsByDayInMonth(temp.db, accountId, '2026-11')).toEqual([])
  })
})

/**
 * The SQL `ORDER BY` and the JS `compareCards` are two statements of one rule. Nothing but this
 * test stops them drifting apart — and when the day-3 review found the ordering bug, it was
 * present in both places at once, which is exactly the failure mode.
 */
describe('the SQL order and the domain comparator agree', () => {
  it('sort the same fixture identically, including mixed UTC offsets', () => {
    const fixture = [
      // Same wall-clock text, different offsets: the second happened first.
      makeCard(accountId, { occurred_at: '2026-09-09T23:45:00+03:30', sort_index: 0 }),
      makeCard(accountId, { occurred_at: '2026-09-10T00:15:00+04:30', sort_index: 0 }),
      makeCard(accountId, { occurred_at: '2026-09-09T20:00:00+00:00', sort_index: 1 }),
      makeCard(accountId, { occurred_at: '2026-09-09T23:30:00+03:30', sort_index: 0 }),
      makeCard(accountId, { occurred_at: '2026-09-09T09:00:00+03:30', sort_index: 5 }),
    ]
    for (const card of fixture) createCard(temp.db, { ...card, day: '2026-09-09' }, { by: 'owner' })

    const fromSql = listCardsByDay(temp.db, accountId, '2026-09-09').map((card) => card.id)
    const fromDomain = [...fixture].sort(compareCards).map((card) => card.id)

    expect(fromSql).toEqual(fromDomain)
  })
})

describe('getMaxSortIndex', () => {
  it('is null for an empty day, so the domain can start at zero', () => {
    expect(getMaxSortIndex(temp.db, accountId, '2026-09-09')).toBeNull()
  })

  it('is the highest index in that day only', () => {
    createCard(temp.db, makeCard(accountId, { day: '2026-09-09', sort_index: 0 }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-09-09', sort_index: 4 }), { by: 'owner' })
    createCard(temp.db, makeCard(accountId, { day: '2026-09-10', sort_index: 9 }), { by: 'owner' })

    expect(getMaxSortIndex(temp.db, accountId, '2026-09-09')).toBe(4)
  })
})

describe('listBalanceAffectingCards', () => {
  it('returns only the balance-affecting cards, in balance order', () => {
    createCard(temp.db, makeCard(accountId, { body: 'analysis' }), { by: 'owner' })
    createCard(
      temp.db,
      makeResultCard(accountId, {
        occurred_at: '2026-09-09T18:00:00+03:30',
        profit_minor: 500,
        body: 'second',
      }), { by: 'owner' },
    )
    createCard(
      temp.db,
      makeResultCard(accountId, {
        occurred_at: '2026-09-09T10:00:00+03:30',
        profit_minor: 100,
        body: 'first',
      }), { by: 'owner' },
    )

    expect(listBalanceAffectingCards(temp.db, accountId).map((card) => card.body)).toEqual([
      'first',
      'second',
    ])
  })

  /**
   * The point of the day-9 change, asserted directly: the selected kinds are **exactly** the ones
   * the registry flags, not a list this test or the query writes down.
   *
   * A fifth kind with balance terms makes this pass with no edit here, and a query that went back to
   * naming a kind fails it — which is what "the balance query no longer names a kind" has to mean if it
   * is to stay true. Since R-b (23B-1c) that is a `#trade` as well as a `#result`.
   */
  it('selects exactly the kinds the registry gives balance terms', () => {
    const expected = CARD_KIND_LIST.filter((kind) => kind.balanceTerms.length > 0).map((kind) => kind.id)

    // One card of every kind the registry declares, built from the kind's own schema so a fifth
    // kind needs nothing added here either — a #live as a moment of the trade already written (0057).
    const written = new Map<string, Card>()
    for (const kind of CARD_KIND_LIST) written.set(kind.id, insertCardOfKind(temp.db, accountId, kind, written))

    const selected = listBalanceAffectingCards(temp.db, accountId).map((card) => card.kind)

    expect([...new Set(selected)].sort()).toEqual([...expected].sort())
    expect(selected).toHaveLength(expected.length)
  })

  /**
   * **The empty-registry case, pinned as a platform assumption.**
   *
   * `BALANCE_KIND_SLOTS` is built by joining one `?` per flagged kind, so a registry in which
   * nothing affects the balance produces the literal `kind IN ()`. Most SQL engines reject that as
   * a syntax error; SQLite accepts it and evaluates it to false. The repository is correct *because
   * of* that, so the assumption is tested rather than trusted — the same reasoning as D-018, where
   * a CHECK's three-valued logic was load-bearing and invisible.
   *
   * **What this proves, precisely:** the SQL primitive, not `listBalanceAffectingCards` itself.
   * `BALANCE_KIND_IDS` is computed once at import from the real registry, which is never empty, so
   * the function cannot be driven into this state without injecting a registry — a seam that would
   * exist only for this test. `data-integrity-reviewer` confirmed the hand-written string here is
   * byte-for-byte what `BALANCE_KIND_SLOTS` produces when the filter finds nothing, which is what
   * makes the substitution honest rather than adjacent.
   */
  it('is a legal query, returning nothing, when no kind affects the balance', () => {
    createCard(temp.db, makeResultCard(accountId), { by: 'owner' })

    const rows = temp.db
      .prepare('SELECT id FROM cards WHERE account_id = ? AND kind IN ()')
      .all(accountId)

    expect(rows).toEqual([])
  })
})

describe('updateCard', () => {
  it('moves a card to another day', () => {
    const card = makeCard(accountId)
    createCard(temp.db, card, { by: 'owner' })

    const moved = updateCard(temp.db, card.id, { day: '2026-09-11' }, '2026-09-11T08:00:00+03:30', { by: 'owner' })

    expect(moved?.day).toBe('2026-09-11')
    expect(listCardsByDay(temp.db, accountId, '2026-09-09')).toEqual([])
    expect(listCardsByDay(temp.db, accountId, '2026-09-11')).toHaveLength(1)
  })

  it('refuses a patch that would break the kind-conditional rules, leaving the row untouched', () => {
    const note = makeCard(accountId, { kind: 'NOTE', timeframe: null })
    createCard(temp.db, note, { by: 'owner' })

    expect(() => updateCard(temp.db, note.id, { profit_minor: 500 }, note.updated_at, { by: 'owner' })).toThrow()
    expect(getCard(temp.db, note.id)).toEqual(note)
  })

  it('returns null for a card that does not exist', () => {
    expect(updateCard(temp.db, makeCard(accountId).id, { body: 'x' }, '2026-09-10T08:00:00+03:30', { by: 'owner' })).toBeNull()
  })
})
