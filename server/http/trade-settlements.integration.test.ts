import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The day read carries the cards that settle its cards — from whatever day they are filed on** (UX-2, D-382).
 *
 * A closing deal's `#result` is filed on its own day (D-335), so a trade's outcome cannot be read from the trade's
 * day alone: his 386789618 was a 10-07 trade closed on 10-08. Through the real route.
 */

let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const OPENED = '2026-10-07'
const CLOSED = '2026-10-08'
const AT = '2026-10-08T18:00:00+03:30'

function journal() {
  const app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT),
  })
  const account = createAccount(temp.db, makeAccount({ opened_on: OPENED, initial_balance_minor: 1_000_000 }))
  const trade = (accountId = account.id, overrides: Partial<Card> = {}): Card =>
    createCard(temp.db, makeTradeCard(accountId, { day: OPENED, occurred_at: '2026-10-07T21:10:00+03:30', ...overrides }), { by: 'owner' })
  const result = (settles: Card, overrides: Partial<Card> = {}): Card =>
    createCard(temp.db, makeResultCard(settles.account_id, {
      day: CLOSED, occurred_at: '2026-10-08T12:47:03+03:30', mt5_broker_time: '2026-10-08T12:17:03',
      settles_card_id: settles.id, loss_minor: 420, ...overrides,
    }), { by: 'owner' })
  const settlementsOn = async (day: string, accountId = account.id) =>
    ((await (await app.request(`/api/accounts/${accountId}/days/${day}`)).json()) as { settlements: Record<string, Card[]> })
      .settlements
  return { account, trade, result, settlementsOn }
}

describe("a day's settlements", () => {
  it('holds a result filed on another day than the trade it settles, under the trade’s id', async () => {
    const { trade, result, settlementsOn } = journal()
    const held = trade()
    const close = result(held)

    expect(await settlementsOn(OPENED)).toEqual({ [held.id]: [close] })
  })

  it('lists partial closes first to last, and has no key for a card nothing settles', async () => {
    const { trade, result, settlementsOn } = journal()
    const held = trade()
    const alone = trade(undefined, { occurred_at: '2026-10-07T22:00:00+03:30' })
    const later = result(held, { occurred_at: '2026-10-08T13:10:10+03:30', mt5_broker_time: '2026-10-08T12:40:10', profit_minor: 100, loss_minor: 0 })
    const first = result(held)

    const settlements = await settlementsOn(OPENED)
    expect(settlements[held.id]?.map((card) => card.id)).toEqual([first.id, later.id])
    expect(alone.id in settlements).toBe(false)
  })

  it('is empty on the day the result itself is filed, when its trade is on another', async () => {
    const { trade, result, settlementsOn } = journal()
    result(trade())
    expect(await settlementsOn(CLOSED)).toEqual({})
  })

  it('leaves out a result he deleted', async () => {
    const { trade, result, settlementsOn } = journal()
    const held = trade()
    const kept = result(held)
    const gone = result(held, { occurred_at: '2026-10-08T13:10:10+03:30' })
    deleteCard(temp.db, gone.id, AT)

    expect((await settlementsOn(OPENED))[held.id]?.map((card) => card.id)).toEqual([kept.id])
  })

  it('never shows one account the cards of another — even a link the write rules would have refused', async () => {
    const { account, trade, result, settlementsOn } = journal()
    const other = createAccount(temp.db, makeAccount({ opened_on: OPENED }))
    const theirs = trade(other.id)
    const theirClose = result(theirs)
    const mine = trade()
    expect(await settlementsOn(OPENED, account.id)).toEqual({})
    expect(Object.keys(await settlementsOn(OPENED, other.id))).toEqual([theirs.id])

    // `settlesLinkRefusal` never lets a link cross accounts, so the only way to meet one is a row put there by hand.
    // The read is scoped by account on its own and does not lean on that rule having held.
    temp.db.prepare('UPDATE cards SET settles_card_id = ? WHERE id = ?').run(mine.id, theirClose.id)
    expect(await settlementsOn(OPENED, account.id)).toEqual({})
  })
})
