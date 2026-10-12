import { createServer, type Server } from 'node:http'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { FillComparison } from '../../shared/fill-confirms-instrument.ts'
import type { Instrument } from '../../shared/schemas/instrument.ts'
import type { TerminalSnapshot } from '../../shared/schemas/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import * as instruments from '../repository/instruments.ts'
import { type TerminalSource } from '../terminal/connector.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { ALPARI_READING } from '../test-support/instrument-row.ts'
import { connectorAt } from '../test-support/terminal-source.ts'
import { listenFetchable } from '../test-support/fetchable-port.ts'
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
/**
 * **The journal account linked to login 53196379** (INSTR-1, migration 0027): the definition a fill confirms is the
 * one of the account the terminal is logged in to, found from the same `/snapshot` read that asserts the login.
 */
let account: string

beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount({ name: 'Alpari_Demo_2', mt5_account_number: 53_196_379 })).id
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
  const port = await listenFetchable(fake)
  return { url: `http://127.0.0.1:${String(port)}`, paths }
}

function seeded(of: string = account): Instrument {
  const row = instruments.getInstrument(temp.db, of, 'XAUUSD')
  if (row === null) throw new Error('the fixture database gives the account XAUUSD')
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

/**
 * A stand-in connector answering `/symbol` — what the MetaTrader confirm reads, unlike the fill route — on his
 * terminal: since 0027 that confirm asks `/snapshot` first, for the account whose definition it is.
 */
async function fakeSymbols(status: number, body: unknown): Promise<{ url: string }> {
  fake = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname
    const serves = path === '/symbol'
    if (path === '/snapshot') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify(HIS_TERMINAL))
      return
    }
    response.writeHead(serves ? status : 404, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify(serves ? body : {}))
  })
  const port = await listenFetchable(fake)
  return { url: `http://127.0.0.1:${String(port)}` }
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
 * The row is about to say that account 53196379 proved these figures. If the terminal answering is a different
 * account, the journal would be recording a login that never saw this fill — the precise failure `confirmed_login`
 * was invented to prevent, repeated in the column next to it.
 */
describe('the login the fill claims', () => {
  /**
   * **Rewritten in INSTR-1.** The terminal here is on 12345678, and the definition in question is now that login's
   * account's — so the 409 naming both logins needs a journal account linked to 12345678. With one, the fill claiming
   * 53196379 is refused exactly as before, and NEITHER account's row is written.
   */
  it('is refused when the terminal is logged in to another journal account, and nothing is written on either', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'the terminal’s account', mt5_account_number: 12_345_678 })).id
    const { url } = await fakeConnector(200, SNAPSHOT) // account 12345678

    const response = await post(url, HIS_FILL)

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ terminal_login: 12_345_678, claimed_login: LOGIN })
    expect(seeded()).toMatchObject({ value_source: 'SEEDED', fill_ticket: null })
    expect(seeded(other)).toMatchObject({ value_source: 'SEEDED', fill_ticket: null })
  })

  /**
   * Whose fill it is, is asked before whose definition it is: a terminal on another login than the fill names is the
   * 409 that says both logins, whether or not any journal account is linked to the terminal's.
   */
  it('is refused with both logins when the terminal is on a login no journal account is linked to', async () => {
    const { url } = await fakeConnector(200, SNAPSHOT) // account 12345678

    const response = await post(url, HIS_FILL)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ terminal_login: 12_345_678, claimed_login: LOGIN })
    expect(seeded()).toMatchObject({ value_source: 'SEEDED', fill_ticket: null })
  })

  /** The fill names the terminal's own login, and nothing in the journal is linked to it: there is no definition to confirm. */
  it('is a 404 when the fill is that login’s and no journal account is linked to it, and nothing is written', async () => {
    const { url } = await fakeConnector(200, SNAPSHOT) // account 12345678

    expect((await post(url, { ...HIS_FILL, login: 12_345_678 })).status).toBe(404)
    expect(seeded()).toMatchObject({ value_source: 'SEEDED', fill_ticket: null })
  })

  /** The fill is written to the account the terminal is on — and to no other account holding the same symbol. */
  it('confirms the terminal’s own account, and leaves another account’s XAUUSD as it was', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'closed Alpari', mt5_account_number: 53_080_421 })).id
    const before = seeded(other)
    const { url } = await hisTerminal()

    expect((await post(url, HIS_FILL)).status).toBe(200)
    expect(seeded()).toMatchObject({ value_source: 'MANUAL', fill_login: LOGIN, fill_ticket: 'POSITION:385735537' })
    expect(seeded(other)).toEqual(before)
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
      lot_step: 1, min_lot: 1, ...ALPARI_READING, currency_profit: 'USD', account_currency: 'USD',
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
  /**
   * D-252's rule: never guessed, never matched by near-miss. The journal cannot confirm a row it lacks.
   *
   * **Rewritten in INSTR-1.** This asserted `paths` was `[]` — the symbol was looked up in the global table before
   * the terminal was read. Whether the symbol is defined is now a question about ONE account, and which account is
   * what `/snapshot` answers: so the terminal is read exactly once, for that, and never for a specification.
   */
  it('is a 404, after one read of the terminal to learn whose definition it would be, and nothing is written', async () => {
    const { url, paths } = await hisTerminal()

    expect((await post(url, HIS_FILL, 'EURUSD')).status).toBe(404)
    expect(paths).toEqual(['/snapshot'])
    expect(temp.db.prepare(`SELECT COUNT(*) AS n FROM instruments WHERE value_source <> 'SEEDED'`).get()).toEqual({ n: 0 })
  })
})
