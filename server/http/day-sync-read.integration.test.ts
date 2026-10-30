import { createServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { createTerminalSource, type TerminalSource } from '../terminal/connector.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { DEALS } from '../test-support/deals-snapshot.ts'
import { FETCH_BAD_PORTS, listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { DaySyncAnswer } from './day-sync.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **What the day sync's read asks MetaTrader for, and what it makes of an answer that is not a history** — through
 * the real app and real `fetch`, against a real local HTTP server standing in for the connector.
 *
 * These cases were held by the fill panel's `GET /api/terminal/deals` until that route was removed (SYNC-1, D-442).
 * They were never about that panel: the window, the refusals of a bad day or an unknown account, and the four ways a
 * read is not `present` are properties of the one connector call the day sync makes too — so they are asked of it here.
 *
 * The fake connector **asserts the query it was given**, rather than ignoring it: the window is the one thing here that
 * a caller could get wrong in a way no assertion about the answer would notice (§7's banner on preconditions that are
 * believed instead of checked).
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

const DAY = '2026-10-06'
const HIS_LOGIN = 53_196_379

function appWith(source: TerminalSource) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, () => NOW)
  return app
}

/** The instant the reads are made at — pinned, because the whole-history read ends two days after it (`historyWindowFor`). */
const NOW = new Date('2026-10-08T12:00:00+03:30')

/**
 * A stand-in connector answering `/deals`, recording the window it was asked for — on a port `fetch` will call
 * (`listenFetchable`, D-327). `first` is for the one test that hands it a bad port on purpose.
 */
async function fakeDeals(status: number, body: unknown, first = 0): Promise<{ url: string; asked: string[] }> {
  const asked: string[] = []
  fake = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    if (url.pathname !== '/deals') {
      response.writeHead(404, { 'Content-Type': 'application/json' })
      response.end('{}')
      return
    }
    asked.push(`${url.searchParams.get('from') ?? ''}..${url.searchParams.get('to') ?? ''}`)
    response.writeHead(status, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(body))
  })
  const port = await listenFetchable(fake, first)
  return { url: `http://127.0.0.1:${String(port)}`, asked }
}

function account() {
  return createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: HIS_LOGIN, opened_on: DAY }))
}

async function preview(source: TerminalSource, accountId: string, day = DAY) {
  const response = await appWith(source).request(`/api/terminal/day-sync?day=${day}&account=${accountId}`)
  return { status: response.status, body: (await response.json()) as DaySyncAnswer }
}

describe('the window', () => {
  it('is what the connector is actually asked for: his day with a day either side', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    const { status, body } = await preview(connectorAt(url), account().id)
    expect(status).toBe(200)
    expect(body.connector_url).toBe(url)
    // And, since TERM-1 (D-831): his day holds a proving trade of a symbol no fill has proved on this account, so the
    // account's whole history is read before anything is confirmed — from a day before it opened to two days after now.
    expect(asked).toEqual(['1791158400..1791417600', `1791158400..${String(NOW.getTime() / 1000 + 2 * 86_400)}`])
  })

  it('refuses a day it cannot read, and asks the connector nothing', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    const { id } = account()
    for (const day of ['', 'today', '2026-13-01', '06-10-2026']) {
      expect((await preview(connectorAt(url), id, day)).status).toBe(400)
    }
    expect(asked).toEqual([])
  })

  it('refuses an account it does not have, and asks the connector nothing', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    expect((await preview(connectorAt(url), 'nope')).status).toBe(404)
    expect(asked).toEqual([])
  })
})

describe('a row priced at its instrument’s own scale', () => {
  /**
   * His US30 opening of 10-06 — position 385787639, the fill that proves migration 0013's multiplier (D-274). US30 is
   * priced to one decimal where gold is priced to two, so a write path that assumed a scale would store a price ten
   * times out. Held by the fill panel's route until SYNC-1; asked of the card the sync writes, which is what is kept.
   */
  it('writes his US30 opening with US30’s own price and the broker’s commission', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const source = connectorAt(url)
    const { id } = account()
    const { body } = await preview(source, id)
    const applied = await appWith(source).request('/api/terminal/day-sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day: DAY, account: id, fingerprint: body.fingerprint, ticked: ['DEAL:342046468'] }),
    })
    expect(applied.status).toBe(201)
    expect(listCardsByDay(temp.db, id, DAY)).toMatchObject([
      { mt5_ticket: 'DEAL:342046468', symbol: 'US30', direction: 'LONG', entry_price_scaled: 515_509, volume_lots_hundredths: 1, commission_minor: -1 },
    ])
  })
})

describe('a row the journal cannot price', () => {
  /**
   * A symbol the journal has no row for is refused by the broker's exact string, and the rest of the day is still
   * offered. The absence is **constructed** — US30's row deleted in this test's own journal — rather than a fixture deal
   * invented with a symbol nobody traded (the fixture's own rule).
   */
  it('refuses a symbol the journal has no row for, by the broker’s exact string, beside the rows it can write', async () => {
    // The ACCOUNT'S row (0027): a definition is the account's own, so the absence is constructed on the account synced.
    const { id } = account()
    expect(temp.db.prepare("DELETE FROM instruments WHERE account_id = ? AND symbol = 'US30'").run(id).changes).toBe(1)
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await preview(connectorAt(url), id)
    if (body.proposal?.ok !== true) throw new Error(`expected a proposal, got ${JSON.stringify(body.proposal)}`)
    expect(body.proposal.refused).toEqual([{ ticket: 'DEAL:342046468', symbol: 'US30', refusal: { reason: 'unknown-symbol', symbol: 'US30' } }])
    expect(body.proposal.rows.map((row) => row.ticket)).toContain('DEAL:341997839')
  })
})

describe('when there is nothing to read', () => {
  it('reports an absent connector as absence, not as a fault — and proposes nothing', async () => {
    const source = createTerminalSource('http://127.0.0.1:1', undefined, 50, 50)
    const { body } = await preview(source, account().id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'connector' })
    expect(body).toMatchObject({ proposal: null, fingerprint: null })
  })

  it('reports an absent terminal with its own reason', async () => {
    const { url } = await fakeDeals(503, { ok: false, reason: 'terminal', error: 'the terminal is not running' })
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'terminal' })
  })

  /**
   * **A refusal the broker's own numbers forced is not a defect in this app** (D-241). The connector
   * names it `conversion`; the two are kept apart so a broker whose commission is not a whole number of
   * cents never appears as "something is broken".
   */
  it('keeps a conversion refusal apart from a defect', async () => {
    const { url } = await fakeDeals(502, { ok: false, reason: 'conversion', error: 'deal 1 commission is not whole' })
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading).toEqual({ state: 'refused', detail: 'deal 1 commission is not whole' })
  })

  it('reports an answer in the wrong shape as unreadable', async () => {
    const { url } = await fakeDeals(200, { ...DEALS, deals: [{ ticket: 'DEAL:1' }] })
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading.state).toBe('unreadable')
  })

  /**
   * **A re-read of a symbol that was never sampled is a connector defect, not a stale clock** (D-264).
   * The schema refuses it, so the whole reading is `unreadable` rather than a clock verdict that would
   * have to pretend the market was closed.
   */
  it('reports a re-read of an unsampled symbol as unreadable', async () => {
    const clock = { samples: DEALS.clock.samples, recheck: { symbol: 'EURUSD', quote_time: 1, host_unix_ms: 1 } }
    const { url } = await fakeDeals(200, { ...DEALS, clock })
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading.state).toBe('unreadable')
  })

  /** A history with nothing in it is still a history: it is read, and the clock it could not measure refuses the sync (D-321). */
  it('reports an empty history as read, not as absence', async () => {
    const empty = { ...DEALS, deals: [], balance_deal_times: [], clock: { samples: [], recheck: null } }
    const { url } = await fakeDeals(200, empty)
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading.state).toBe('present')
    expect(body.proposal).toMatchObject({ ok: false, refusal: { reason: 'clock', clock: 'no-quote' } })
  })
})

/**
 * **Why 23B-1's full run once read `absent` from a fake that was there** (D-327). `fetch` refuses the Fetch
 * Standard's bad ports before connecting, and `listen(0)` on this machine can hand a fake one of them — measured as
 * `http://127.0.0.1:10080/deals … bad port` under load. These hold the mechanism and the harness's answer to it.
 */
describe('a fake connector on a port fetch refuses', () => {
  /** A bad port nothing on this machine is using, so the case is never skipped by chance. */
  async function aFreeBadPort(): Promise<number> {
    for (const port of [...FETCH_BAD_PORTS].filter((candidate) => candidate > 1024)) {
      const probe = createNetServer()
      const free = await new Promise<boolean>((resolve) => {
        probe.once('error', () => { resolve(false) })
        probe.listen(port, '127.0.0.1', () => { resolve(true) })
      })
      if (free) {
        await new Promise<void>((resolve) => { probe.close(() => { resolve() }) })
        return port
      }
    }
    throw new Error('every bad port above 1024 is taken on this machine')
  }

  it('is read as absent — the failure 23B-1 saw, with the fake listening the whole time', async () => {
    const port = await aFreeBadPort()
    fake = createServer((_request, response) => { response.end('{}') })
    await new Promise<void>((resolve) => { fake?.listen(port, '127.0.0.1', resolve) })
    const { body } = await preview(connectorAt(`http://127.0.0.1:${String(port)}`), account().id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('is never where a fake listens: handed one, it takes another, and the read is present', async () => {
    const bad = await aFreeBadPort()
    const { url } = await fakeDeals(200, DEALS, bad)
    expect(url).not.toBe(`http://127.0.0.1:${String(bad)}`)
    const { body } = await preview(connectorAt(url), account().id)
    expect(body.reading.state).toBe('present')
  })

  it('knows the same bad ports fetch does', async () => {
    for (const port of FETCH_BAD_PORTS) {
      const refusal = await fetch(`http://127.0.0.1:${String(port)}/`).then(
        () => 'answered',
        (error: unknown) => String((error as { cause?: { message?: string } }).cause?.message),
      )
      expect(refusal, `port ${String(port)}`).toBe('bad port')
    }
  })
})
