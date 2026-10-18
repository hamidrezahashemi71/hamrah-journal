import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { ExitSlippages } from '../../shared/exit-slippage.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The day read carries each exit's slippage, derived on the read and stored nowhere** (EXIT-PRICE part 1, D-462).
 * Through the real route, because what is being proved is the read: which cards it measures, against which trade —
 * on whatever day that trade is filed — and that it writes nothing.
 *
 * The fixture trade is long XAUUSD, and the recorder saw its stop at 4389.41 and its target at 4403.54 at the close.
 *
 * Red-proofs, against this file alone. One run: the day's own results left out of what is measured (only the
 * `settlements` ones kept) and the parent read dropped, so a trade on another day is not found — the four cases that
 * read the result's own day went red. A second run: the account scope taken off `listSettledCards` — the two-accounts
 * case went red, alone.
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
const AT_CLOSE = { close_stop_scaled: 438_941, close_target_scaled: 440_354 }

function journal() {
  const app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT),
  })
  const account = createAccount(temp.db, makeAccount({ opened_on: OPENED, initial_balance_minor: 1_000_000 }))
  let ticket = 342_000_000
  const next = (): string => `DEAL:${String((ticket += 1))}`
  const trade = (overrides: Partial<Card> = {}, accountId = account.id): Card =>
    createCard(temp.db, makeTradeCard(accountId, { day: OPENED, occurred_at: '2026-10-07T21:10:00+03:30', mt5_ticket: next(), ...AT_CLOSE, ...overrides }), { by: 'owner' })
  const result = (settles: Card, overrides: Partial<Card> = {}): Card =>
    createCard(temp.db, makeResultCard(settles.account_id, {
      day: CLOSED, occurred_at: '2026-10-08T12:47:03+03:30', mt5_broker_time: '2026-10-08T12:17:03', mt5_ticket: next(),
      settles_card_id: settles.id, loss_minor: 420, exit_price_scaled: 438_916, exit_price_scale: 100, exit_reason: 'STOP', ...overrides,
    }), { by: 'owner' })
  const slippageOn = async (day: string, accountId = account.id): Promise<ExitSlippages> =>
    ((await (await app.request(`/api/accounts/${accountId}/days/${day}`)).json()) as { exit_slippage: ExitSlippages }).exit_slippage
  return { account, trade, result, slippageOn }
}

describe("a day's slippage", () => {
  it('measures a stop fill against the trade’s stop at close: 4389.16 on a long stopped at 4389.41 is −0.25', async () => {
    const { trade, result, slippageOn } = journal()
    const close = result(trade({ day: CLOSED, occurred_at: '2026-10-08T09:00:00+03:30' }))
    expect(await slippageOn(CLOSED)).toEqual({ [close.id]: { against: 'STOP', scaled: -25 } })
  })

  it('reads it on the trade’s day and on the result’s day alike, when the two are not the same day', async () => {
    const { trade, result, slippageOn } = journal()
    const close = result(trade())
    const expected = { [close.id]: { against: 'STOP', scaled: -25 } }
    // On the trade's day the result arrives in `settlements`; on the result's own day its trade is read from another.
    expect(await slippageOn(OPENED)).toEqual(expected)
    expect(await slippageOn(CLOSED)).toEqual(expected)
  })

  it('measures a target fill against the target: 4403.64 on a long is +0.10', async () => {
    const { trade, result, slippageOn } = journal()
    const close = result(trade(), { exit_price_scaled: 440_364, exit_reason: 'TARGET', profit_minor: 1_884, loss_minor: 0 })
    expect(await slippageOn(CLOSED)).toEqual({ [close.id]: { against: 'TARGET', scaled: 10 } })
  })

  it('has one entry per close that has one: a hand close has no key, the stop that took the rest does', async () => {
    const { trade, result, slippageOn } = journal()
    const held = trade()
    result(held, { exit_price_scaled: 439_800, exit_reason: 'OTHER', profit_minor: 388, loss_minor: 0 })
    const stopped = result(held, { occurred_at: '2026-10-08T13:10:10+03:30', mt5_broker_time: '2026-10-08T12:40:10' })
    expect(await slippageOn(OPENED)).toEqual({ [stopped.id]: { against: 'STOP', scaled: -25 } })
  })

  it('says nothing when the recorder saw no stop at close, when the reason was not read, and for a result he typed', async () => {
    const { account, trade, result, slippageOn } = journal()
    result(trade({ close_stop_scaled: null, close_target_scaled: null }))
    result(trade(), { exit_reason: null })
    createCard(temp.db, makeResultCard(account.id, { day: CLOSED, profit_minor: 4_200 }), { by: 'owner' })
    expect(await slippageOn(CLOSED)).toEqual({})
    expect(await slippageOn(OPENED)).toEqual({})
  })

  it('says nothing for a result whose trade he deleted, or whose exit is at another scale than the trade’s instrument', async () => {
    const { trade, result, slippageOn } = journal()
    const gone = trade()
    result(gone)
    deleteCard(temp.db, gone.id, AT)
    result(trade(), { exit_price_scaled: 4_389_160, exit_price_scale: 1000 })
    expect(await slippageOn(CLOSED)).toEqual({})
  })

  it('never measures one account’s result against another’s trade — even a link the write rules would have refused', async () => {
    const { account, trade, result, slippageOn } = journal()
    const other = createAccount(temp.db, makeAccount({ opened_on: OPENED }))
    const theirs = trade({}, other.id)
    const mine = result(trade())
    expect(Object.keys(await slippageOn(CLOSED, account.id))).toEqual([mine.id])

    // Put there by hand: `settlesLinkRefusal` never lets a link cross accounts. The read does not lean on that.
    temp.db.prepare('UPDATE cards SET settles_card_id = ? WHERE id = ?').run(theirs.id, mine.id)
    expect(await slippageOn(CLOSED, account.id)).toEqual({})
  })

  it('is stored nowhere: no column holds it, and reading it changes no row', async () => {
    const { trade, result, slippageOn } = journal()
    result(trade())
    const before = JSON.stringify(listAllCards(temp.db))
    expect(Object.keys(await slippageOn(CLOSED))).toHaveLength(1)
    expect(Object.keys(await slippageOn(OPENED))).toHaveLength(1)

    expect(JSON.stringify(listAllCards(temp.db))).toBe(before)
    const columns = (temp.db.prepare("SELECT name FROM pragma_table_info('cards')").all() as { name: string }[]).map((row) => row.name)
    expect(columns).toContain('exit_price_scaled')
    expect(columns.filter((name) => name.includes('slippage'))).toEqual([])
  })
})

/**
 * **And the part of its trade each close closed** (UX-5, 0028, D-498) — the same read, the same cards, the same
 * parents. His FeneFX position 12497401: a 3.30-lot sell closed as 1.65 + 1.65.
 *
 * Red-proof, against this file alone: `closed_parts` derived from the day's own cards as parents, without the read of
 * a trade filed on another day — the case below went red on the result's day.
 */
describe("a day's closed parts", () => {
  it('says 1.65 of 3.30 for each half, on the trade’s day and on the results’ day, and nothing for a whole close', async () => {
    const { account, trade, result } = journal()
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT) })
    const partsOn = async (day: string): Promise<unknown> =>
      ((await (await app.request(`/api/accounts/${account.id}/days/${day}`)).json()) as { closed_parts: unknown }).closed_parts

    const halved = trade({ volume_lots_hundredths: 330 })
    const first = result(halved, { closed_volume_lots_hundredths: 165 })
    const second = result(halved, { closed_volume_lots_hundredths: 165, occurred_at: '2026-10-08T13:10:10+03:30', mt5_broker_time: '2026-10-08T12:40:10' })
    result(trade({ volume_lots_hundredths: 15 }), { closed_volume_lots_hundredths: 15 })
    result(trade({ volume_lots_hundredths: 15 }), { closed_volume_lots_hundredths: null })

    const expected = { [first.id]: { closed: 165, of: 330 }, [second.id]: { closed: 165, of: 330 } }
    expect(await partsOn(OPENED)).toEqual(expected)
    expect(await partsOn(CLOSED)).toEqual(expected)
    // Derived, never stored: no card gained or lost a value by being read.
    expect(listAllCards(temp.db).filter((card) => card.closed_volume_lots_hundredths !== null)).toHaveLength(3)
  })
})
