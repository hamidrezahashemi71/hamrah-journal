import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { BrokerQuote } from '../../shared/quote.ts'
import type { PriceAlert, PriceAlertInput } from '../../shared/schemas/price-alert.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { getPriceAlert, markPriceAlertFired } from '../repository/price-alerts.ts'
import type { QuoteSource } from '../terminal/quote-source.ts'
import { makeAccount, makeCard, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { priceAlertRoutes } from './price-alert-routes.ts'

/**
 * **«هشدار قیمت» — the routes he sets, re-arms and deletes them through** (5L-D part B, D-551). The quote is a stand-in
 * `QuoteSource`; the broker's clock is a measurement as the day sync keeps it (+03:00).
 */
const NOW = new Date('2026-10-14T09:00:00Z') // broker 12:00
const BROKER_NOON = Date.UTC(2026, 9, 14, 12, 0, 0) / 1000
const LOGIN = 96_938

let temp: TempDb
let quote: BrokerQuote | null
const quotes: QuoteSource = { readQuote: (symbol) => Promise.resolve(quote === null ? { state: 'absent', reason: 'terminal' } : { state: 'present', quote: { ...quote, symbol } }) }
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  quote = { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 335_800, ask_scaled: 335_830, quote_time: BROKER_NOON - 1, account_login: LOGIN, server: 'FeneFX-Server' }
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-14', offset_minutes: 180, measured_at: '2026-10-14T11:00:00+03:30' })
})
afterEach(() => { temp.cleanup() })

const routes = () => priceAlertRoutes({ db: temp.db, quotes, now: () => NOW, newId: () => testId('price') })
const input = (over: Partial<PriceAlertInput> = {}): PriceAlertInput => ({ symbol: 'XAUUSD', price: '3358.40', direction: 'up', note: '', card_id: null, multi_day: false, ...over })
async function set(over: Partial<PriceAlertInput> = {}, account = accountId) {
  const response = await routes().request(`/accounts/${account}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input(over)) })
  return { status: response.status, body: await response.json() }
}

describe('setting a price alert', () => {
  it('stores the level at the instrument’s scale, armed on the broker’s day, with the card it was set from', async () => {
    const card = makeCard(accountId)
    createCard(temp.db, card, { by: 'owner' })
    const { status, body } = await set({ note: 'سقف دیروز', card_id: card.id, multi_day: true })
    expect(status).toBe(201)
    expect(body).toMatchObject({
      symbol: 'XAUUSD', price_scaled: 335_840, price_scale: 100, direction: 'up', approach: 'from_below', note: 'سقف دیروز', card_id: card.id,
      multi_day: 1, state: 'armed', armed_count: 1, armed_broker_day: '2026-10-14',
    })
  })

  it.each([
    ['up', '3358.30', 'already-above'], // the Ask is 3358.30: already there
    ['down', '3358.00', 'already-below'], // the Bid is 3358.00
    ['either', '3358.10', 'at-level'], // inside the spread
  ] as const)('refuses %s at %s against the price now: %s', async (direction, price, refused) => {
    expect(await set({ direction, price })).toEqual({ status: 409, body: { refused } })
  })

  it('learns an either alert’s side from the price now, and sets it all the same with no price to read', async () => {
    expect((await set({ direction: 'either', price: '3360.00' })).body).toMatchObject({ approach: 'from_below' })
    expect((await set({ direction: 'either', price: '3350.00' })).body).toMatchObject({ approach: 'from_above' })
    quote = null
    expect(await set({ direction: 'up', price: '3300.00' })).toMatchObject({ status: 201, body: { approach: 'from_below' } })
    expect((await set({ direction: 'either', price: '3300.00' })).body).toMatchObject({ approach: null })
  })

  it('reads a level with zeros beyond the symbol’s digits as the same level (D-1212)', async () => {
    expect(await set({ direction: 'up', price: '3360.000' })).toMatchObject({ status: 201, body: { price_scaled: 336_000 } })
  })

  it.each([
    [{ symbol: 'EURUSD' }, 'unknown-symbol'],
    [{ price: '3358.405' }, 'bad-price'],
    [{ price: 'high' }, 'bad-price'],
    [{ price: '0' }, 'bad-price'],
  ])('refuses %j: %s', async (over, refused) => {
    expect(await set(over)).toEqual({ status: 409, body: { refused } })
  })

  it('refuses an account whose broker clock was never measured — its day cannot end without one', async () => {
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: 12_345 })).id
    expect(await set({}, other)).toEqual({ status: 409, body: { refused: 'no-clock' } })
  })

  it('refuses a note longer than sixty characters, and a card of another account', async () => {
    expect((await set({ note: 'x'.repeat(61) })).status).toBe(400)
    const foreign = makeCard(createAccount(temp.db, makeAccount()).id)
    createCard(temp.db, foreign, { by: 'owner' })
    expect((await set({ card_id: foreign.id })).status).toBe(404)
  })
})

describe('re-arming and deleting', () => {
  it('re-arms a fired alert from today, as its next arming — and leaves an armed one alone', async () => {
    const { body } = await set({ price: '3360.00' })
    const alert = body as PriceAlert
    const rearm = () => routes().request(`/accounts/${accountId}/${alert.id}/rearm`, { method: 'POST' })
    expect((await rearm()).status).toBe(409)

    markPriceAlertFired(temp.db, alert.id, '2026-10-14T12:30:00+03:30', 336_000)
    const response = await rearm()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ state: 'armed', armed_count: 2, fired_at: null, fired_quote_scaled: null, approach: 'from_below' })
  })

  /** FIELD-1A item 3 (D-575). */
  it('expires an armed alert of the account, and refuses one that fired or already expired', async () => {
    const alert = (await set({ price: '3360.00' })).body as PriceAlert
    const expire = (account = accountId, id = alert.id) => routes().request(`/accounts/${account}/${id}/expire`, { method: 'POST' })
    const other = createAccount(temp.db, makeAccount()).id
    expect((await expire(other)).status).toBe(404)
    expect(getPriceAlert(temp.db, alert.id)?.state).toBe('armed')

    const response = await expire()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ id: alert.id, state: 'expired', armed_count: 1, fired_at: null })
    const again = await expire()
    expect({ status: again.status, body: await again.json() }).toEqual({ status: 409, body: { refused: 'not-expirable' } })

    // Armed again on purpose (the owner's ruling), it can be expired again.
    expect((await routes().request(`/accounts/${accountId}/${alert.id}/rearm`, { method: 'POST' })).status).toBe(200)
    expect((await expire()).status).toBe(200)

    const firedOne = (await set({ price: '3370.00' })).body as PriceAlert
    markPriceAlertFired(temp.db, firedOne.id, '2026-10-14T12:30:00+03:30', 337_000)
    expect((await expire(accountId, firedOne.id)).status).toBe(409)
    expect(getPriceAlert(temp.db, firedOne.id)).toMatchObject({ state: 'fired', fired_quote_scaled: 337_000 })
  })

  it('deletes an alert of the account, and only of the account', async () => {
    const { body } = await set()
    const alert = body as PriceAlert
    const other = createAccount(temp.db, makeAccount()).id
    expect((await routes().request(`/accounts/${other}/${alert.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await routes().request(`/accounts/${accountId}/${alert.id}`, { method: 'DELETE' })).status).toBe(204)
    expect(getPriceAlert(temp.db, alert.id)).toBeNull()
  })

  it('lists the armed ones first', async () => {
    const first = (await set({ price: '3360.00' })).body as PriceAlert
    const second = (await set({ price: '3370.00' })).body as PriceAlert
    markPriceAlertFired(temp.db, second.id, '2026-10-14T12:30:00+03:30', 337_000)
    const listed = (await (await routes().request(`/accounts/${accountId}`)).json()) as PriceAlert[]
    expect(listed.map((alert) => alert.id)).toEqual([first.id, second.id])
  })
})
