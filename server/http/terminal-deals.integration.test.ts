import { createServer, type Server } from 'node:http'
import { createServer as createNetServer } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { createTerminalSource, type TerminalSource } from '../terminal/connector.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { DEALS, DEALS_CLOCK_STUCK, SYNTHETIC_STOP_DEALS } from '../test-support/deals-snapshot.ts'
import { FETCH_BAD_PORTS, listenFetchable } from '../test-support/fetchable-port.ts'
import { makeAccount, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import { dealWindowFor, readsTheOpening, type DealsAnswer } from './terminal-deals.ts'
import { mountTerminal } from './terminal.ts'

/**
 * `GET /api/terminal/deals` through the real app and real `fetch`, against a real local HTTP server
 * standing in for the connector (day 21) — the same arrangement as `terminal.integration.test.ts`.
 *
 * The fake connector **asserts the query it was given**, rather than ignoring it: the window is the one
 * thing here that a caller could get wrong in a way no assertion about the answer would notice (§7's
 * banner on preconditions that are believed instead of checked).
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
  mountTerminal(app, source, temp.db)
  return app
}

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

function accountBoundTo(login: number | null) {
  return createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: login }))
}

async function readDeals(source: TerminalSource, accountId: string, day = DAY) {
  const response = await appWith(source).request(`/api/terminal/deals?day=${day}&account=${accountId}`)
  return { status: response.status, body: (await response.json()) as DealsAnswer }
}

const offerFor = (body: DealsAnswer, ticket: string) => body.offers.find((offer) => offer.deal.ticket === ticket)

describe('the window', () => {
  it('is his day with a day either side, in whole seconds on the broker’s clock', () => {
    // 1791286533 is the broker's 2026-10-06T11:35:33, so that day's midnight is 1791244800.
    expect(dealWindowFor(DAY)).toEqual({ from: 1_791_244_800 - 86_400, to: 1_791_244_800 + 2 * 86_400 })
  })

  /**
   * 23B-4: a day sync judges the exact-sum rule's opening money only when its read holds the opening day — on that
   * day's tab and the next, whose windows start at or before its broker midnight — and not on any later tab.
   */
  it('reaches the day the account opened on that day’s tab and the next, and on no later one', () => {
    expect(['2026-10-06', '2026-10-07', '2026-10-08'].map((day) => readsTheOpening(dealWindowFor(day), '2026-10-06'))).toEqual([true, true, false])
  })

  it('is what the connector is actually asked for', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(asked).toEqual(['1791158400..1791417600'])
  })

  it('refuses a day it cannot read, and asks the connector nothing', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    const account = accountBoundTo(HIS_LOGIN)
    for (const day of ['', 'today', '2026-13-01', '06-10-2026']) {
      const response = await appWith(connectorAt(url)).request(
        `/api/terminal/deals?day=${day}&account=${account.id}`,
      )
      expect(response.status).toBe(400)
    }
    expect(asked).toEqual([])
  })

  it('refuses an account it does not have', async () => {
    const { url, asked } = await fakeDeals(200, DEALS)
    const response = await appWith(connectorAt(url)).request(`/api/terminal/deals?day=${DAY}&account=nope`)
    expect(response.status).toBe(404)
    expect(asked).toEqual([])
  })
})

describe('his own day, read end to end', () => {
  it('offers the two gold openings, with the commission from the field', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { status, body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)

    expect(status).toBe(200)
    expect(body.connector_url).toBe(url)
    expect(body.reading.state).toBe('present')
    expect(body.binding).toBe('matching')
    expect(body.clock).toEqual({ state: 'measured', offset_minutes: 180 })

    expect(offerFor(body, 'DEAL:341997839')?.outcome).toEqual({
      ok: true,
      fill: {
        seed: {
          symbol: 'XAUUSD',
          direction: 'LONG',
          entry_price_scaled: 414_674,
          volume_lots_hundredths: 1,
          // The order's, joined on by `dealOffersFor` from the deal's own `order` field (21C) — and his
          // order carried none: he sets the stop after entry (D-319, corrected 2026-10-08).
          stop_price_scaled: null,
          target_price_scaled: null,
        },
        mt5_ticket: 'DEAL:341997839',
        position_id: 385_735_537,
        order: 385_735_537,
        commission_minor: -7,
        swap_minor: 0,
        broker_time: '2026-10-06T11:35:33',
        occurred_at: expect.stringMatching(/^2026-10-06T\d\d:\d\d:33[+-]\d\d:\d\d$/) as string,
        clock_assumed: false, // the read's own measurement is of the deal's own date (D-358)
        scale: 100,
      },
    })

    const big = offerFor(body, 'DEAL:342074340')
    expect(big?.outcome.ok === true && big.outcome.fill.commission_minor).toBe(-113)
    /**
     * **And its stop is empty, end to end** (21C): no order was read for this one, so the journal knows of
     * no stop on it — null, never a figure nobody set, and the fill is still offered.
     */
    expect(big?.outcome.ok === true && big.outcome.fill.seed.stop_price_scaled).toBeNull()
  })

  /**
   * **The 21C join, kept proven on a SYNTHETIC order** (D-319, the owner's ruling): an opening order that
   * does carry a stop gives the offer that stop, paired by the deal's own `order` field.
   */
  it('gives a deal the stop its opening order carried (synthetic order)', async () => {
    const { url } = await fakeDeals(200, SYNTHETIC_STOP_DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    const gold = offerFor(body, 'DEAL:341997839')
    expect(gold?.outcome.ok === true && gold.outcome.fill.seed.stop_price_scaled).toBe(414_149)
    expect(gold?.outcome.ok === true && gold.outcome.fill.seed.target_price_scaled).toBe(415_199)
  })

  it('reports the deposits it left out rather than dropping them silently', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.balance_deals_on_day).toBe(10)
  })

  /**
   * **Addendum B's red proof**: the window is three days wide, so a deposit a second before the broker's
   * midnight and one at the next midnight are both *read* — and neither is *this day's*. Counting the
   * window gave 12 here; the day is 10.
   */
  it('counts only the deposits on the broker’s day, not the window’s', async () => {
    const midnight = 1_791_244_800
    const stamps = [midnight - 1, ...DEALS.balance_deal_times, midnight + 86_400]
    const { url } = await fakeDeals(200, { ...DEALS, balance_deal_times: stamps })
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading.state === 'present' && body.reading.snapshot.balance_deal_times).toHaveLength(12)
    expect(body.balance_deals_on_day).toBe(10)
  })

  /**
   * **Day 22 changed this test's claim** (D-306). It asserted the US30 deal was refused as an unknown
   * symbol, which was true only because D-273 held the row back. Migration 0013 seeds it, so his real
   * US30 opening is now OFFERED — at US30's own scale, `51550.9` being `515509` at 10, not at gold's 100.
   */
  it('offers his US30 opening at US30’s own scale, now that the journal has the row', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    const us30 = offerFor(body, 'DEAL:342046468')?.outcome
    expect(us30?.ok).toBe(true)
    expect(us30?.ok === true && us30.fill.seed).toMatchObject({ symbol: 'US30', direction: 'LONG', entry_price_scaled: 515_509, volume_lots_hundredths: 1 })
    expect(us30?.ok === true && us30.fill.scale).toBe(10)
    expect(us30?.ok === true && us30.fill.commission_minor).toBe(-1)
  })

  /**
   * The refusal the test above used to prove, still proved: a symbol the journal has no row for is refused
   * by the broker's exact string. The absence is **constructed** — US30's row deleted in this test's own
   * journal — rather than a fixture deal invented with a symbol nobody traded (the fixture's own rule).
   */
  it('refuses a symbol the journal has no row for, by the broker’s exact string, with no price', async () => {
    temp.db.prepare("DELETE FROM instruments WHERE symbol = 'US30'").run()
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(offerFor(body, 'DEAL:342046468')?.outcome).toEqual({
      ok: false,
      refusal: { reason: 'unknown-symbol', symbol: 'US30' },
    })
  })

  it('refuses both closing deals, which belong to a #result', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    for (const ticket of ['DEAL:342001982', 'DEAL:342133428']) {
      expect(offerFor(body, ticket)?.outcome).toEqual({
        ok: false,
        refusal: { reason: 'not-an-opening-deal', entry: 'OUT' },
      })
    }
  })

  /**
   * **The double-fill guard, read from the store** (D-235, D-258). The ticket already on a live `#trade`
   * is the one the offer must refuse, and the list of taken tickets comes from `cards` — not from
   * anything this request computed.
   */
  it('refuses a deal a live #trade already holds', async () => {
    const account = accountBoundTo(HIS_LOGIN)
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, mt5_ticket: 'DEAL:341997839' }))

    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), account.id)
    expect(offerFor(body, 'DEAL:341997839')?.outcome).toEqual({
      ok: false,
      refusal: { reason: 'ticket-taken', ticket: 'DEAL:341997839' },
    })
    // And the other opening deal is still offered: the guard is per ticket, not per read.
    expect(offerFor(body, 'DEAL:342074340')?.outcome.ok).toBe(true)
  })

  /**
   * A `#plan` filled from the same position holds `POSITION:385735537`, and should (D-235): three kinds
   * about one position are three records of one thing. Only a `#trade` on this DEAL ticket blocks it.
   */
  it('is not blocked by the #plan that was filled from the same position', async () => {
    const account = accountBoundTo(HIS_LOGIN)
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, kind: 'PLAN', mt5_ticket: 'POSITION:385735537' }))

    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), account.id)
    expect(offerFor(body, 'DEAL:341997839')?.outcome.ok).toBe(true)
  })
})

describe('the account the history came from', () => {
  /**
   * D-244's three states, judged against the account the deals were read **beside** — the connector
   * answers both under one lock, so the login cannot belong to a different read than the rows.
   */
  it('says matching when the terminal is the account he is in', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.binding).toBe('matching')
  })

  it('says mismatched when the terminal is logged in to another account', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(53_080_421).id)
    expect(body.binding).toBe('mismatched')
    // The offers are still computed, so the screen can say WHICH history it is refusing to fill from.
    expect(body.offers).toHaveLength(5)
  })

  it('says unbound when the journal account has no login yet', async () => {
    const { url } = await fakeDeals(200, DEALS)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(null).id)
    expect(body.binding).toBe('unbound')
  })
})

describe('the clock', () => {
  it('offers every deal with no instant when the quote has not moved', async () => {
    const { url } = await fakeDeals(200, DEALS_CLOCK_STUCK)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)

    expect(body.clock).toMatchObject({ state: 'unmeasurable', reason: 'quote-not-advancing' })
    const offer = offerFor(body, 'DEAL:341997839')
    expect(offer?.outcome.ok).toBe(true)
    expect(offer?.outcome.ok === true && offer.outcome.fill.occurred_at).toBeNull()
    // The broker's own stamp is still there, which is the point of keeping it verbatim.
    expect(offer?.outcome.ok === true && offer.outcome.fill.broker_time).toBe('2026-10-06T11:35:33')
  })
})

describe('when there is nothing to read', () => {
  it('reports an absent connector as absence, not as a fault', async () => {
    const source = createTerminalSource('http://127.0.0.1:1', undefined, 50, 50)
    const { body } = await readDeals(source, accountBoundTo(HIS_LOGIN).id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'connector' })
    expect(body).toMatchObject({ binding: null, clock: null, offers: [] })
  })

  it('reports an absent terminal with its own reason', async () => {
    const { url } = await fakeDeals(503, { ok: false, reason: 'terminal', error: 'the terminal is not running' })
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'terminal' })
  })

  /**
   * **A refusal the broker's own numbers forced is not a defect in this app** (D-241). The connector
   * names it `conversion`; the two are kept apart so a broker whose commission is not a whole number of
   * cents never appears as "something is broken".
   */
  it('keeps a conversion refusal apart from a defect', async () => {
    const { url } = await fakeDeals(502, { ok: false, reason: 'conversion', error: 'deal 1 commission is not whole' })
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading).toEqual({ state: 'refused', detail: 'deal 1 commission is not whole' })
  })

  it('reports an answer in the wrong shape as unreadable', async () => {
    const { url } = await fakeDeals(200, { ...DEALS, deals: [{ ticket: 'DEAL:1' }] })
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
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
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading.state).toBe('unreadable')
  })

  it('reports an empty history as an empty list, not as absence', async () => {
    const empty = { ...DEALS, deals: [], balance_deal_times: [], clock: { samples: [], recheck: null } }
    const { url } = await fakeDeals(200, empty)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading.state).toBe('present')
    expect(body.offers).toEqual([])
    expect(body.clock).toMatchObject({ state: 'unmeasurable', reason: 'no-quote' })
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
    const { body } = await readDeals(connectorAt(`http://127.0.0.1:${String(port)}`), accountBoundTo(HIS_LOGIN).id)
    expect(body.reading).toEqual({ state: 'absent', reason: 'connector' })
  })

  it('is never where a fake listens: handed one, it takes another, and the read is present', async () => {
    const bad = await aFreeBadPort()
    const { url } = await fakeDeals(200, DEALS, bad)
    expect(url).not.toBe(`http://127.0.0.1:${String(bad)}`)
    const { body } = await readDeals(connectorAt(url), accountBoundTo(HIS_LOGIN).id)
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
