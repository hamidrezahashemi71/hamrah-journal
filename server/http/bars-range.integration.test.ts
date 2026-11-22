import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { BarsRangeAnswer } from '../../shared/schemas/bars-range.ts'
import { createAccount } from '../repository/accounts.ts'
import type { BarsReading, BarsSource } from '../terminal/bars-source.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { barsRangeRoutes } from './bars-range.ts'

/**
 * **A symbol's M1 high and low between two broker minutes** (SIG-HIST-1 item 5, D-1077): the bars of the window only, at
 * the account's own scale, a named absence for every way of having none, and a request that is not one refused — read
 * from a connector fake that answers what MetaTrader holds; nothing is written.
 */
const T = 1_763_640_000 // a whole broker minute
let temp: TempDb
let accountId: string
const asked: (readonly [number, number])[] = []
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: 53_196_379 })).id // XAUUSD at 2 decimals (the test trigger)
  asked.length = 0
})
afterEach(() => { temp.cleanup() })

const bar = (minute: number, low: number, high: number) => ({ time: T + minute * 60, low_scaled: low, high_scaled: high })
function source(reading: BarsReading | ((from: number, to: number) => BarsReading)): BarsSource {
  return { readBars: (_symbol, from, to) => { asked.push([from, to]); return Promise.resolve(typeof reading === 'function' ? reading(from, to) : reading) } }
}
const present = (bars: ReturnType<typeof bar>[], price_scale = 100): BarsReading => ({ state: 'present', snapshot: { symbol: 'XAUUSD', timeframe: 'M1', price_scale, bars } })
const ask = async (routes: ReturnType<typeof barsRangeRoutes>, from: number, to: number, symbol = 'XAUUSD', account = accountId) =>
  routes.request(`/${symbol}?account=${account}&from=${String(from)}&to=${String(to)}`)
const answer = async (response: Response): Promise<BarsRangeAnswer> => {
  expect(response.status).toBe(200)
  return response.json() as Promise<BarsRangeAnswer>
}

describe('the high and the low between two minutes', () => {
  it('of the bars inside the window only, the forming minute included, at the account\'s scale', async () => {
    const routes = barsRangeRoutes(source(present([bar(0, 400_000, 400_900), bar(1, 399_100, 400_200), bar(2, 400_050, 401_300), bar(9, 390_000, 410_000)])), temp.db)
    expect(await answer(await ask(routes, T, T + 120))).toEqual({ state: 'present', price_scale: 100, high_scaled: 401_300, low_scaled: 399_100, bars: 3 })
    expect(asked).toEqual([[T, T + 120]])
  })

  it.each([
    ['no connector', { state: 'absent', reason: 'connector' } as const, { state: 'absent', reason: 'connector' }],
    ['a connector from before /bars', { state: 'absent', reason: 'route' } as const, { state: 'absent', reason: 'route' }],
    ['an answer of another shape', { state: 'unreadable', detail: 'x' } as const, { state: 'unreadable' }],
    ['no bar in the minutes asked', present([]), { state: 'absent', reason: 'no-bars' }],
    ['another scale than the account\'s', present([bar(0, 4_000_000, 4_009_000)], 1000), { state: 'absent', reason: 'other-scale' }],
  ])('%s is said, never a figure', async (_, reading, expected) => {
    expect(await answer(await ask(barsRangeRoutes(source(reading), temp.db), T, T + 60))).toEqual(expected)
  })

  it('asks nothing for a symbol the account does not define', async () => {
    expect(await answer(await ask(barsRangeRoutes(source(present([])), temp.db), T, T + 60, 'EURUSD'))).toEqual({ state: 'absent', reason: 'undefined-symbol' })
    expect(asked).toEqual([])
  })

  it('refuses a request that is not one: not a minute, reversed, more than a day, a bad symbol; an unknown account is a 404', async () => {
    const routes = barsRangeRoutes(source(present([])), temp.db)
    for (const [from, to] of [[T + 30, T + 60], [T + 60, T], [T, T + 86_460]] as const) expect((await ask(routes, from, to)).status).toBe(400)
    expect((await ask(routes, T, T + 86_400)).status).toBe(200) // exactly a day is allowed
    expect((await ask(routes, T, T + 60, 'xau-usd')).status).toBe(400)
    expect((await ask(routes, T, T + 60, 'XAUUSD', '00000000-0000-4000-8000-00000000dead')).status).toBe(404)
  })
})
