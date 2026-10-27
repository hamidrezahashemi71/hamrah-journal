import { createServer, type Server } from 'node:http'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import { createAccount } from '../repository/accounts.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { listOffsets } from '../repository/broker-clock-offsets.ts'
import { DEALS, DEALS_CLOCK_STUCK } from '../test-support/deals-snapshot.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { createApp } from './app.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **Every read that measures the broker's clock keeps the measurement** (owner's ruling, day 23B-3; D-347). The history
 * exists so a deal is placed with the offset valid on its own date (23B-4) — and it has to be filling **before**
 * 2026-10-25, when Alpari's clock is expected to move, or the days before the change have nothing to be placed by.
 *
 * His read of 10-06 measures +03:00 on the broker's 10-06 (`DEALS`, his real clock samples). What must NOT be kept is
 * as important: a clock that could not be measured, and a terminal on another login.
 */

let temp: TempDb
let fake: Server | null = null

beforeEach(() => {
  temp = makeTempDb()
})
afterEach(async () => {
  temp.cleanup()
  if (fake !== null) await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
  fake = null
})

const HIS_LOGIN = 53_196_379

async function journal(snapshot: DealsSnapshot, login: number = HIS_LOGIN) {
  fake = createServer((_request, response) => {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(snapshot))
  })
  const source = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db)
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: login, opened_on: '2026-10-06' }))
  const kept = () => listOffsets(temp.db, account.id).map((row) => [row.login, row.broker_day, row.offset_minutes])
  return { app, account, kept }
}

const READS = {
  'the day sync': (id: string) => `/api/terminal/day-sync?day=2026-10-06&account=${id}`,
  'sync what is missing': (id: string) => `/api/terminal/missing-sync?account=${id}`,
} as const

describe('the broker clock’s history', () => {
  it.each(Object.entries(READS))('is kept by %s', async (_name, url) => {
    const { app, account, kept } = await journal(DEALS)
    expect((await app.request(url(account.id))).status).toBe(200)
    expect(kept()).toEqual([[HIS_LOGIN, '2026-10-06', 180]])
  })

  it('keeps a repeated measurement once, and its first time stands', async () => {
    const { app, account, kept } = await journal(DEALS)
    await app.request(READS['the day sync'](account.id))
    const first = listOffsets(temp.db, account.id)[0]?.measured_at
    await app.request(READS['sync what is missing'](account.id))
    expect(kept()).toEqual([[HIS_LOGIN, '2026-10-06', 180]])
    expect(listOffsets(temp.db, account.id)[0]?.measured_at).toBe(first)
  })

  /** A closed market: the quote stood still, so no offset was measured — and none is invented. */
  it('keeps nothing when the clock could not be measured', async () => {
    const { app, account, kept } = await journal(DEALS_CLOCK_STUCK)
    for (const url of Object.values(READS)) await app.request(url(account.id))
    expect(kept()).toEqual([])
  })

  /**
   * **A fresh account, no deal yet** (WRAP-3-LIVE item 4, D-764; found in SIM-1): the connector samples only the
   * symbols of returned deals, so this account never got a clock — no mood could be set and R29/R4 judged nothing until
   * its first fill. The journal now names the newest card's symbol, and a read with no deal samples that one.
   */
  it.each(Object.entries(READS))('is kept by %s for an account with no deal, from its newest card’s symbol', async (_name, url) => {
    const asked: string[] = []
    const noDeals: DealsSnapshot = { ...DEALS, deals: [], deals_refused: [], opening_orders: [], orders: [], orders_refused: [], balance_deals: [], balance_deal_times: [] }
    fake = createServer((request, response) => {
      const symbol = new URL(request.url ?? '/', 'http://x').searchParams.get('clock_symbol')
      asked.push(symbol ?? '')
      // What the real connector does: with no deal, the named symbol is sampled — and with no name, nothing is.
      const clock = symbol === 'XAUUSD'
        ? { samples: [{ symbol, quote_time: 1_791_313_384, host_unix_ms: 1_791_302_584_123 }], recheck: { symbol, quote_time: 1_791_313_385, host_unix_ms: 1_791_302_585_624 } }
        : { samples: [], recheck: null }
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ ...noDeals, clock }))
    })
    const source = connectorAt(`http://127.0.0.1:${String(await listenFetchable(fake))}`)
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    mountTerminal(app, source, temp.db)
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: HIS_LOGIN, opened_on: '2026-10-06' }))
    createCard(temp.db, makeCard(account.id, { kind: 'TRADE', day: '2026-10-05', occurred_at: '2026-10-05T12:00:00+03:30', body: 'An older card on another symbol', symbol: 'US30' }), BY_OWNER)
    createCard(temp.db, makeCard(account.id, { kind: 'TRADE', day: '2026-10-06', occurred_at: '2026-10-06T12:00:00+03:30', body: 'His newest card', symbol: 'XAUUSD' }), BY_OWNER)

    expect((await app.request(url(account.id))).status).toBe(200)
    expect(asked).toEqual(['XAUUSD'])
    expect(listOffsets(temp.db, account.id).map((row) => [row.login, row.broker_day, row.offset_minutes])).toEqual([[HIS_LOGIN, '2026-10-06', 180]])
  })

  /** D-244: another login's server says nothing about this account's deals. */
  it('keeps nothing when the terminal is on another login', async () => {
    const { app, account, kept } = await journal(DEALS, 61_000_001)
    for (const url of Object.values(READS)) await app.request(url(account.id))
    expect(kept()).toEqual([])
  })
})
