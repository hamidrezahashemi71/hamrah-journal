import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { FillComparison } from '../../shared/fill-confirms-instrument.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import * as instruments from '../repository/instruments.ts'
import { type TerminalSource } from '../terminal/connector.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SNAPSHOT } from '../test-support/terminal-snapshot.ts'
import { createApp } from './app.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **`POST /api/terminal/instruments/:symbol/confirm-fill`** (day 20) — the second confirmation, and the
 * one that works on his broker.
 *
 * Its own file rather than more of `terminal.integration.test.ts`, which is already past the length
 * rule: this route reads a different connector endpoint (`/snapshot`, never `/symbol`) and refuses for
 * entirely different reasons, so it shares no fixtures worth sharing.
 *
 * **The fill in every case below is his real one** — position 385735537 on login 53196379, 0.01 lot
 * XAUUSD, 4146.74 → 4152.00, profit 5.26 USD (D-270). A tidier fixture would make this suite agree with
 * code that is wrong about his actual broker, which is the failure the whole feature exists to prevent.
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

/** The instant the route writes, pinned so a test reads it rather than believing it. */
const AT = new Date('2026-10-06T14:45:00+03:30')

const LOGIN = 53_196_379

/** His fill, in the journal's integers. 4146.74 is `414674` at scale 100; $5.26 is `526` minor. */
const HIS_FILL = {
  login: LOGIN,
  ticket: 'POSITION:385735537',
  open_price_scaled: 414_674,
  close_price_scaled: 415_200,
  volume_lots_hundredths: 1,
  profit_minor: 526,
}

/** A terminal logged in to the account his fill happened on. `SNAPSHOT`'s own login is a different one. */
const HIS_TERMINAL: TerminalSnapshot = { ...SNAPSHOT, account: { ...SNAPSHOT.account, number: LOGIN } }

function appWith(source: TerminalSource) {
  const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
  mountTerminal(app, source, temp.db, () => AT)
  return app
}

/**
 * A stand-in connector, recording **every path it was asked for**. The record is the point of one case
 * below: this route must not depend on `/symbol`, because `/symbol` is what refuses on his broker.
 */
async function fakeConnector(status: number, body: unknown): Promise<{ url: string; paths: string[] }> {
  const paths: string[] = []
  fake = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    paths.push(path)
    const serves = path === '/snapshot'
    response.writeHead(serves ? status : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(serves ? body : {}))
  })
  await new Promise<void>((resolve) => { fake?.listen(0, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${String((fake.address() as AddressInfo).port)}`, paths }
}

function seeded(): Instrument {
  const row = instruments.getInstrument(temp.db, 'XAUUSD')
  if (row === null) throw new Error('the migrated database seeds XAUUSD')
  return row
}

/** Every case posts through the real app and real `fetch`, as he would from the screen. */
async function post(url: string, body: unknown, symbol = 'XAUUSD') {
  return appWith(connectorAt(url)).request(`/api/terminal/instruments/${symbol}/confirm-fill`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** A stand-in connector answering `/symbol` — what the MetaTrader confirm reads, unlike the fill route. */
async function fakeSymbols(status: number, body: unknown): Promise<{ url: string }> {
  fake = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    const serves = path === '/symbol'
    response.writeHead(serves ? status : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(serves ? body : {}))
  })
  await new Promise<void>((resolve) => { fake?.listen(0, '127.0.0.1', resolve) })
  return { url: `http://127.0.0.1:${String((fake.address() as AddressInfo).port)}` }
}

/** The terminal he was logged in to when the fill happened, serving `/snapshot` and nothing else. */
async function hisTerminal(): Promise<{ url: string; paths: string[] }> {
  return fakeConnector(200, HIS_TERMINAL)
}

describe('confirming an instrument from a real fill', () => {
  it('records MANUAL and the whole fill, and moves not one figure', async () => {
    const before = seeded()
    const { url } = await hisTerminal()

    const response = await post(url, HIS_FILL)

    expect(response.status).toBe(200)
    const after = seeded()
    expect(after.value_source).toBe('MANUAL')
    expect(after.updated_at).toBe('2026-10-06T14:45:00+03:30')
    expect({
      price_scale: after.price_scale,
      value_per_unit_minor: after.value_per_unit_minor,
      lot_step: after.lot_step,
      min_lot: after.min_lot,
      created_at: after.created_at,
    }).toEqual({
      price_scale: before.price_scale,
      value_per_unit_minor: before.value_per_unit_minor,
      lot_step: before.lot_step,
      min_lot: before.min_lot,
      created_at: before.created_at,
    })
  })

  /** The evidence is the whole point: a confirmation nobody can re-check is not evidence. */
  it('stores the ticket, both prices, the volume and the profit as given', async () => {
    const { url } = await hisTerminal()
    await post(url, HIS_FILL)

    expect({
      fill_login: seeded().fill_login,
      fill_ticket: seeded().fill_ticket,
      fill_open_price_scaled: seeded().fill_open_price_scaled,
      fill_close_price_scaled: seeded().fill_close_price_scaled,
      fill_volume_lots_hundredths: seeded().fill_volume_lots_hundredths,
      fill_profit_minor: seeded().fill_profit_minor,
    }).toEqual({
      fill_login: LOGIN,
      fill_ticket: 'POSITION:385735537',
      fill_open_price_scaled: 414_674,
      fill_close_price_scaled: 415_200,
      fill_volume_lots_hundredths: 1,
      fill_profit_minor: 526,
    })
  })

  /** Migration 0010's column means `symbol_info` agreed, which it did not. It must stay empty. */
  it('leaves confirmed_login null — a fill is not a specification reading', async () => {
    const { url } = await hisTerminal()
    await post(url, HIS_FILL)

    expect(seeded().confirmed_login).toBeNull()
  })

  /**
   * **The reason this route exists.** On his broker the specification comparison refuses — its tick pair
   * derives 1000 and its contract size 10000 (D-259) — and that refusal stays. A fill must be able to
   * confirm anyway, so this route must not consult `/symbol` at all.
   */
  it('confirms without ever asking the connector for the specification', async () => {
    const { url, paths } = await hisTerminal()

    // The paths assertion comes FIRST, so a route that grew a dependency on `/symbol` goes red naming
    // that and not its status — 11d's lesson about a red that fires on the wrong assertion.
    const response = await post(url, HIS_FILL)
    expect(paths).toEqual(['/snapshot'])
    expect(response.status).toBe(200)
  })

  /** A losing fill proves the multiplier exactly as well as a winning one: the magnitude is what counts. */
  it('confirms from a losing fill, whose profit is negative', async () => {
    const { url } = await hisTerminal()
    const losing = { ...HIS_FILL, open_price_scaled: 415_200, close_price_scaled: 414_674, profit_minor: -526 }

    expect((await post(url, losing)).status).toBe(200)
    expect(seeded().fill_profit_minor).toBe(-526)
  })
})

describe('a fill that does not prove the figure', () => {
  /**
   * **$0.53 is what Alpari's own `trade_tick_value` predicts for this fill, and he was paid $5.26.**
   * The refusal carries both numbers, so the screen can show the arithmetic rather than a verdict.
   */
  it('refuses a profit the row does not predict, naming both figures, and writes nothing', async () => {
    const { url } = await hisTerminal()

    const response = await post(url, { ...HIS_FILL, profit_minor: 53 })

    expect(response.status).toBe(409)
    const body = (await response.json()) as { error: string; comparison?: FillComparison }
    /**
     * **Which 409 this is, asserted before anything is read off it** (day 21). There are four, and the
     * first of them — the terminal could not be read — carries no `comparison` at all. Without this line
     * a fake connector that merely answered slowly reported itself as
     * `TypeError: Cannot read properties of undefined (reading 'refusals')`, which says nothing about
     * what went wrong (§7's banner; see `server/test-support/terminal-source.ts`).
     */
    expect(body.error, body.error).toContain('does not prove')
    expect(body.comparison?.refusals).toEqual([{ reason: 'profit-disagrees', predictedMinor: 526, reportedMinor: 53 }])
    expect(seeded().value_source).toBe('SEEDED')
    expect(seeded().fill_ticket).toBeNull()
  })

  /** Opened and closed at one price: every multiplier predicts nothing, so no multiplier is proved. */
  it('refuses a fill that opened and closed at the same price', async () => {
    const { url } = await hisTerminal()

    const response = await post(url, { ...HIS_FILL, close_price_scaled: 414_674, profit_minor: 526 })

    expect(response.status).toBe(409)
    const body = (await response.json()) as { comparison: FillComparison }
    expect(body.comparison.refusals).toEqual([{ reason: 'no-price-distance', priceScaled: 414_674 }])
    expect(seeded().value_source).toBe('SEEDED')
  })
})

/**
 * **The login is asserted, never believed** (§7's banner, and D-264's lesson one layer along).
 *
 * `instruments` is global and a fill is not: the row is about to say that account 53196379 proved these
 * figures. If the terminal answering is a different account, the journal would be recording a login that
 * never saw this fill — the precise failure `confirmed_login` was invented to prevent, repeated in the
 * column next to it.
 */
describe('the login the fill claims', () => {
  it('is refused when the terminal is logged in to another account, and nothing is written', async () => {
    const { url } = await fakeConnector(200, SNAPSHOT) // account 12345678

    const response = await post(url, HIS_FILL)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ terminal_login: 12_345_678, claimed_login: LOGIN })
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('is refused when there is no terminal to ask', async () => {
    const { url } = await fakeConnector(503, { ok: false, reason: 'terminal', error: 'not running' })

    const response = await post(url, HIS_FILL)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ reading: { state: 'absent', reason: 'terminal' } })
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('is refused when the connector itself is not running', async () => {
    const { url } = await hisTerminal()
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null

    const response = await post(url, HIS_FILL)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ reading: { state: 'absent', reason: 'connector' } })
    expect(seeded().value_source).toBe('SEEDED')
  })
})

describe('a body that is not a fill', () => {
  it.each([
    ['an ORDER ticket, which has not been executed', { ticket: 'ORDER:385735537' }],
    ['a bare ticket number', { ticket: '385735537' }],
    ['a profit of zero, which proves nothing', { profit_minor: 0 }],
    ['a fractional price', { open_price_scaled: 4146.74 }],
    ['a volume of zero', { volume_lots_hundredths: 0 }],
    ['no login to assert', { login: undefined }],
  ])('refuses %s', async (_what, broken) => {
    const { url } = await hisTerminal()

    expect((await post(url, { ...HIS_FILL, ...broken })).status).toBe(400)
    expect(seeded().value_source).toBe('SEEDED')
  })

  it('refuses a body that is not JSON at all', async () => {
    const { url } = await hisTerminal()
    const app = appWith(connectorAt(url))

    const response = await app.request('/api/terminal/instruments/XAUUSD/confirm-fill', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    })

    expect(response.status).toBe(400)
  })
})

/**
 * **Stored evidence is never replaced, through the route as well as the repository** (owner's ruling,
 * 2026-10-06; D-272).
 *
 * The repository is where the guarantee lives, so these are not a second copy of those tests: they check
 * that the refusal **reaches the screen as something it can act on** — a 409 carrying the fill that
 * stands, rather than a bare failure or, worse, a 200.
 */
describe('an instrument a fill already proves', () => {
  async function alreadyConfirmed(): Promise<string> {
    const { url } = await hisTerminal()
    expect((await post(url, HIS_FILL)).status).toBe(200)
    return url
  }

  it('refuses a second fill with 409, and names the fill that stands', async () => {
    const url = await alreadyConfirmed()
    const second = { ...HIS_FILL, ticket: 'POSITION:379255155', profit_minor: 526 }

    const response = await post(url, second)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ fill: { ticket: 'POSITION:385735537' } })
    expect(seeded().fill_ticket).toBe('POSITION:385735537')
  })

  /**
   * The other control, refused for the same reason. It is unreachable on his broker (D-259), so the
   * terminal here is made to agree with the journal — the only way the MT5 confirm is ever offered.
   */
  it('refuses a MetaTrader confirmation with 409, and the fill survives', async () => {
    await alreadyConfirmed()
    const agreeing = {
      symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10000, contract_value_per_unit_minor: 10000,
      lot_step: 1, min_lot: 1, currency_profit: 'USD', account_currency: 'USD',
      account_login: LOGIN, tick_value_symmetric: true,
    }
    await new Promise<void>((resolve) => { fake?.close(() => { resolve() }) })
    fake = null
    const { url } = await fakeSymbols(200, agreeing)

    const response = await appWith(connectorAt(url)).request(
      '/api/terminal/instruments/XAUUSD/confirm',
      { method: 'POST' },
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ fill: { ticket: 'POSITION:385735537' } })
    const row = seeded()
    expect(row.value_source).toBe('MANUAL')
    expect(row.confirmed_login).toBeNull()
    expect(row.value_per_unit_minor).toBe(10_000)
  })
})

describe('a symbol the journal does not have', () => {
  /** D-252's rule: never guessed, never matched by near-miss. The journal cannot confirm a row it lacks. */
  it('is a 404, and the terminal is not even read', async () => {
    const { url, paths } = await hisTerminal()

    expect((await post(url, HIS_FILL, 'EURUSD')).status).toBe(404)
    expect(paths).toEqual([])
  })
})
