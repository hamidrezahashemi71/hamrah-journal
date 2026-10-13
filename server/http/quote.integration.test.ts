import { createServer, type Server } from 'node:http'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { BrokerQuote, QuoteAnswer } from '../../shared/quote.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createQuoteSource } from '../terminal/quote-source.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **The quote route, through the real adapter and a stand-in connector on loopback** (PLAN-1 item 5).
 *
 * What only this file can hold: that the route reads the terminal through `GET /quote` alone, that every way of not
 * getting a quote is an ordinary `absent` and never an error, that an account the terminal could not be quoting is
 * answered **without asking the terminal at all**, and — the rule of the whole feature — that **nothing is written**:
 * the database is the same bytes after a hundred quotes as before one.
 *
 * Red-proofs, each a mutation of `quote.ts` (the route) or `quote-source.ts` run against this file alone, each red:
 * the terminal asked for an account linked to no login; a 404 from an older connector treated as a fault; the
 * connector's echo of another symbol accepted; the terminal's scale taken for the account's own (a quote at another
 * scale shown).
 */
const NOW = new Date('2026-10-13T09:00:00Z')
/** 12:00:00 on a +03:00 broker clock at `NOW`, as MetaTrader encodes it. */
const BROKER_NOON = Date.UTC(2026, 9, 13, 12, 0, 0) / 1000
const LOGIN = 96_938
const QUOTE: BrokerQuote = { symbol: 'XAUUSD', price_scale: 100, bid_scaled: 415_012, ask_scaled: 415_037, quote_time: BROKER_NOON - 2, account_login: LOGIN, server: 'FeneFX-Server' }

let temp: TempDb
let fake: Server | null = null
let asked: string[]

beforeEach(() => {
  temp = makeTempDb()
  asked = []
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

/** A journal whose connector answers `/quote` with `answer` — or with nothing at all, when `answer` is null. */
async function journal(answer: { status?: number; body: unknown } | null) {
  let url = 'http://127.0.0.1:9' // the discard port: nothing answers there
  if (answer !== null) {
    fake = createServer((request, response) => {
      asked.push(request.url ?? '')
      response.writeHead(answer.status ?? 200, { 'Content-Type': 'application/json' })
      response.end(typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body))
    })
    url = `http://127.0.0.1:${String(await listenFetchable(fake))}`
  }
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => NOW })
  mountTerminal(app, connectorAt(url), temp.db, () => NOW, undefined, undefined, createQuoteSource(url))

  const account = (more: Partial<Account> = {}): Account => createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: LOGIN, ...more }))
  /** The broker's clock as the day sync would have measured it for this login: +03:00. */
  const measured = (accountId: string, login: number = LOGIN): void => {
    recordOffset(temp.db, { account_id: accountId, login, broker_day: '2026-10-13', offset_minutes: 180, measured_at: '2026-10-13T11:00:00+03:30' })
  }
  const quoteOf = async (accountId: string, symbol = 'XAUUSD') => {
    const response = await app.request(`/api/terminal/quote/${symbol}?account=${accountId}`)
    return { status: response.status, body: (await response.json()) as QuoteAnswer }
  }
  return { app, account, measured, quoteOf }
}

describe('GET /api/terminal/quote/:symbol', () => {
  it('answers the terminal’s Bid and Ask for the account it is logged in to, with the quote’s own age', async () => {
    const { account, measured, quoteOf } = await journal({ body: QUOTE })
    const his = account()
    measured(his.id)

    const { status, body } = await quoteOf(his.id)
    expect(status).toBe(200)
    expect(body).toMatchObject({ state: 'present', symbol: 'XAUUSD', price_scale: 100, bid_scaled: 415_012, ask_scaled: 415_037, age_seconds: 2 })
    expect(asked).toEqual(['/quote?name=XAUUSD'])
  })

  it('writes nothing, however often it is asked', async () => {
    const { account, measured, quoteOf } = await journal({ body: QUOTE })
    const his = account()
    measured(his.id)
    const everything = (): string => JSON.stringify(
      (temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[])
        .map(({ name }) => [name, temp.db.prepare(`SELECT * FROM ${name}`).all()]),
    )
    const before = everything()

    for (let asking = 0; asking < 5; asking += 1) await quoteOf(his.id)
    expect(everything()).toBe(before)
  })

  it.each([
    ['a closed market: the quote is hours old on the broker’s clock', { body: { ...QUOTE, quote_time: BROKER_NOON - 7_200 } }, 'stale'],
    ['a side with no price', { body: { ...QUOTE, ask_scaled: null } }, 'no-price'],
    ['a terminal logged in to another account', { body: { ...QUOTE, account_login: 53_196_379 } }, 'other-account'],
    ['a terminal that quotes the symbol at another scale than the account defines it', { body: { ...QUOTE, price_scale: 1000, bid_scaled: 4_150_125, ask_scaled: 4_150_371 } }, 'scale'],
    ['no terminal', { status: 503, body: { ok: false, reason: 'terminal', error: 'not running' } }, 'terminal'],
    ['a connector from before this route existed', { status: 404, body: { ok: false, error: 'unknown path /quote' } }, 'route'],
    ['a price the connector refused to convert', { status: 502, body: { ok: false, reason: 'conversion', error: 'does not fit' } }, 'unreadable'],
    ['an answer about another symbol', { body: { ...QUOTE, symbol: 'US30' } }, 'unreadable'],
    ['an answer of another shape', { body: { bid: 4150.12 } }, 'unreadable'],
    ['an answer that is not JSON', { body: '<html>' }, 'unreadable'],
  ] as const)('is absent, and still a 200, for %s', async (_label, answer, reason) => {
    const { account, measured, quoteOf } = await journal(answer)
    const his = account()
    measured(his.id)
    expect(await quoteOf(his.id)).toEqual({ status: 200, body: { state: 'absent', reason } })
  })

  it('is absent with no connector at all', async () => {
    const { account, measured, quoteOf } = await journal(null)
    const his = account()
    measured(his.id)
    expect(await quoteOf(his.id)).toEqual({ status: 200, body: { state: 'absent', reason: 'connector' } })
  })

  it('is absent with no measured clock: an age is never guessed', async () => {
    const { account, quoteOf } = await journal({ body: QUOTE })
    expect((await quoteOf(account().id)).body).toEqual({ state: 'absent', reason: 'no-clock' })
  })

  it('does not ask the terminal for an account linked to no login, or for a symbol the account does not define', async () => {
    const { account, quoteOf } = await journal({ body: QUOTE })
    const unlinked = account({ mt5_account_number: null })
    expect((await quoteOf(unlinked.id)).body).toEqual({ state: 'absent', reason: 'other-account' })
    expect((await quoteOf(account({ name: 'Second', mt5_account_number: 53_196_379 }).id, 'EURUSD')).body).toEqual({ state: 'absent', reason: 'undefined-symbol' })
    expect(asked).toEqual([])
  })

  it('refuses a symbol or an account id that is not one, and an account the journal does not hold', async () => {
    const { app, account } = await journal({ body: QUOTE })
    const his = account()
    expect((await app.request(`/api/terminal/quote/xau-usd?account=${his.id}`)).status).toBe(400)
    expect((await app.request('/api/terminal/quote/XAUUSD')).status).toBe(400)
    expect((await app.request('/api/terminal/quote/XAUUSD?account=not-an-id')).status).toBe(400)
    expect((await app.request('/api/terminal/quote/XAUUSD?account=00000000-0000-4000-8000-00000000dead')).status).toBe(404)
    expect(asked).toEqual([])
  })
})
